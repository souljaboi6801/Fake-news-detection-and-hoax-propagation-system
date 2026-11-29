// Dashboard.js (FULL FILE)
// ✅ Kept your full dashboard theme and layout
// ✅ Added simple "News Text Prediction" panel matching the same cyber dark style
// ✅ Uses backend: POST /api/predict-text
// ✅ Did not remove your existing dashboard features

import React, { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import ForceGraph2D from "react-force-graph-2d";
import {
  PieChart,
  Pie,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCcw,
  PlayCircle,
  Network,
  Users,
  Flame,
  Link as LinkIcon,
  FileText,
  Search,
} from "lucide-react";

const API = "http://127.0.0.1:8000/api";

// -----------------------------
// UI Components (Cyber Dark)
// -----------------------------
function StatCard({ title, value, icon: Icon, sub, tone = "neutral" }) {
  const toneCls =
    tone === "danger"
      ? "bg-[#1A0B10] border-red-500/30 shadow-[0_0_40px_rgba(255,51,85,0.08)]"
      : tone === "success"
      ? "bg-[#071613] border-emerald-400/30 shadow-[0_0_40px_rgba(34,197,94,0.08)]"
      : "bg-[#0B1020] border-white/10 shadow-[0_0_40px_rgba(56,189,248,0.05)]";

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border ${toneCls} p-5 transition-all duration-300 hover:-translate-y-[2px] hover:border-white/20`}
    >
      <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
        <div className="absolute -inset-24 bg-[radial-gradient(circle_at_30%_20%,rgba(56,189,248,0.12),transparent_45%),radial-gradient(circle_at_80%_70%,rgba(168,85,247,0.10),transparent_50%)]" />
      </div>

      <div className="relative flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-400">{title}</p>
          <p className="mt-1 text-3xl font-semibold text-slate-100">{value}</p>
          {sub ? <p className="mt-1 text-xs text-slate-400">{sub}</p> : null}
        </div>

        <div className="relative rounded-2xl bg-white/5 p-3">
          <span className="absolute inset-0 rounded-2xl opacity-0 blur-md transition-opacity duration-300 group-hover:opacity-100 bg-white/10" />
          <Icon className="relative h-6 w-6 text-slate-200" />
        </div>
      </div>
    </div>
  );
}

function Panel({ title, subtitle, right, children, bodyClassName = "" }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0B1020] shadow-sm transition-all duration-300 hover:border-white/20 flex flex-col">
      <div className="pointer-events-none absolute inset-0 opacity-[0.35]">
        <div className="absolute -inset-24 bg-[radial-gradient(circle_at_10%_10%,rgba(56,189,248,0.10),transparent_40%),radial-gradient(circle_at_90%_0%,rgba(168,85,247,0.08),transparent_35%)]" />
      </div>

      <div className="relative flex items-start justify-between gap-3 border-b border-white/10 p-5 shrink-0">
        <div>
          <h3 className="text-base font-semibold text-slate-100">{title}</h3>
          {subtitle ? <p className="mt-1 text-xs text-slate-400">{subtitle}</p> : null}
        </div>
        {right ? <div className="shrink-0">{right}</div> : null}
      </div>

      <div className={`relative p-5 flex-1 min-h-0 ${bodyClassName}`}>{children}</div>
    </div>
  );
}

// -----------------------------
// Helpers
// -----------------------------
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const idOf = (n) => String(n?.id ?? n?._id ?? n?.key ?? n?.name ?? n);

const safeDateMs = (x) => {
  const t = x?.timestamp || x?.created_at || x?.createdAt || x?.time;
  if (!t) return null;
  const d = new Date(String(t));
  const ms = d.getTime();
  return Number.isFinite(ms) ? ms : null;
};

export default function Dashboard() {
  // data
  const [stats, setStats] = useState(null);
  const [spreaders, setSpreaders] = useState([]);
  const [depth, setDepth] = useState([]);
  const [graph, setGraph] = useState({ nodes: [], links: [] });
  const [topLinks, setTopLinks] = useState([]);
  const [influPosts, setInfluPosts] = useState([]);

  // status
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  // filters
  const [platformFilter, setPlatformFilter] = useState("");
  const [fakeOnly, setFakeOnly] = useState(false);
  const [minScore, setMinScore] = useState(0.2);

  // UI controls
  const [graphLimit, setGraphLimit] = useState(120);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  // graph
  const [selectedNode, setSelectedNode] = useState(null);
  const fgRef = useRef(null);

  // Post Details Drawer
  const [selectedPostId, setSelectedPostId] = useState(null);
  const [postDetails, setPostDetails] = useState(null);
  const [postLoading, setPostLoading] = useState(false);
  const [postErr, setPostErr] = useState("");

  // Timeline replay
  const [replayOn, setReplayOn] = useState(false);
  const [replayT, setReplayT] = useState(0);

  // edge animation tick
  const [tick, setTick] = useState(0);

  // -----------------------------
  // NEW: Text Prediction states
  // -----------------------------
  const [newsText, setNewsText] = useState("");
  const [predictionLoading, setPredictionLoading] = useState(false);
  const [predictionResult, setPredictionResult] = useState("");
  const [predictionError, setPredictionError] = useState("");

  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 100000), 50);
    return () => clearInterval(id);
  }, []);

  // -----------------------------
  // Click-to-open details
  // -----------------------------
  const openPost = async (postId) => {
    try {
      setPostErr("");
      setPostLoading(true);
      setSelectedPostId(postId);
      setPostDetails(null);

      const res = await axios.get(`${API}/post/${postId}`);
      setPostDetails(res.data);
    } catch (e) {
      setPostErr(e?.response?.data?.detail || e?.message || "Failed to load post");
    } finally {
      setPostLoading(false);
    }
  };

  const closePost = () => {
    setSelectedPostId(null);
    setPostDetails(null);
    setPostErr("");
  };

  // -----------------------------
  // NEW: Predict text
  // -----------------------------
  const checkNewsPrediction = async () => {
    try {
      if (!newsText.trim()) {
        setPredictionError("Please enter some news text.");
        setPredictionResult("");
        return;
      }

      setPredictionLoading(true);
      setPredictionError("");
      setPredictionResult("");

      const res = await axios.post(`${API}/predict-text`, {
        text: newsText,
      });

      setPredictionResult(res.data?.prediction || "No result");
    } catch (e) {
      setPredictionError(
        e?.response?.data?.detail || e?.message || "Prediction failed"
      );
      setPredictionResult("");
    } finally {
      setPredictionLoading(false);
    }
  };

  // -----------------------------
  // Derived data
  // -----------------------------
  const pieData = useMemo(() => {
    if (!stats) return [];
    return [
      { name: "Fake", value: Number(stats.fake_posts || 0) },
      { name: "Real", value: Number(stats.real_posts || 0) },
    ];
  }, [stats]);

  const spreaderChart = useMemo(() => {
    return (spreaders || []).map((x) => ({
      user: String(x.user).slice(0, 12),
      fake_posts: Number(x.fake_posts || 0),
    }));
  }, [spreaders]);

  const longestChains = useMemo(() => (depth || []).slice(0, 10), [depth]);

  const hasTimelineData = useMemo(() => {
    const nodes = graph?.nodes || [];
    const links = graph?.links || [];
    return (
      nodes.some((n) => safeDateMs(n) != null) ||
      links.some((l) => safeDateMs(l) != null)
    );
  }, [graph]);

  // -----------------------------
  // Communities
  // -----------------------------
  const communities = useMemo(() => {
    const nodes = graph?.nodes || [];
    const links = graph?.links || [];

    const adj = new Map();
    nodes.forEach((n) => adj.set(idOf(n), []));
    links.forEach((l) => {
      const a = typeof l.source === "object" ? idOf(l.source) : String(l.source);
      const b = typeof l.target === "object" ? idOf(l.target) : String(l.target);
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push(b);
      adj.get(b).push(a);
    });

    const comp = new Map();
    let cid = 0;

    for (const n of nodes) {
      const nid = idOf(n);
      if (comp.has(nid)) continue;
      cid++;
      const q = [nid];
      comp.set(nid, cid);

      while (q.length) {
        const cur = q.shift();
        const nei = adj.get(cur) || [];
        for (const v of nei) {
          if (!comp.has(v)) {
            comp.set(v, cid);
            q.push(v);
          }
        }
      }
    }
    return comp;
  }, [graph]);

  // -----------------------------
  // Influence + risk
  // -----------------------------
  const influence = useMemo(() => {
    const nodes = graph?.nodes || [];
    const links = graph?.links || [];

    const deg = new Map();
    const out = new Map();

    nodes.forEach((n) => {
      const id = idOf(n);
      deg.set(id, 0);
      out.set(id, 0);
    });

    links.forEach((l) => {
      const s = typeof l.source === "object" ? idOf(l.source) : String(l.source);
      const t = typeof l.target === "object" ? idOf(l.target) : String(l.target);

      deg.set(s, (deg.get(s) || 0) + 1);
      deg.set(t, (deg.get(t) || 0) + 1);
      out.set(s, (out.get(s) || 0) + 1);
    });

    const maxDeg = Math.max(1, ...Array.from(deg.values()));
    const maxOut = Math.max(1, ...Array.from(out.values()));

    const influenceScore = new Map();
    const riskScore = new Map();

    nodes.forEach((n) => {
      const id = idOf(n);
      const d = (deg.get(id) || 0) / maxDeg;
      const o = (out.get(id) || 0) / maxOut;
      const isFake = String(n.label || "").toUpperCase() === "FAKE" ? 1 : 0;

      const infl = 0.65 * d + 0.35 * o;
      const risk = clamp01(0.55 * isFake + 0.45 * infl);

      influenceScore.set(id, infl);
      riskScore.set(id, risk);
    });

    return { deg, out, influenceScore, riskScore };
  }, [graph]);

  // -----------------------------
  // Timeline replay filtered graph
  // -----------------------------
  const graphReplay = useMemo(() => {
    if (!replayOn) return graph;

    const nodes = graph?.nodes || [];
    const links = graph?.links || [];

    const allTimes = [];
    for (const n of nodes) {
      const ms = safeDateMs(n);
      if (ms != null) allTimes.push(ms);
    }
    for (const l of links) {
      const ms = safeDateMs(l);
      if (ms != null) allTimes.push(ms);
    }

    if (allTimes.length === 0) return graph;

    const min = Math.min(...allTimes);
    const max = Math.max(...allTimes);
    const cut = min + (max - min) * replayT;

    const okNodes = new Set(
      nodes
        .filter((n) => {
          const ms = safeDateMs(n);
          return ms == null ? true : ms <= cut;
        })
        .map((n) => idOf(n))
    );

    const linksF = links.filter((l) => {
      const s = typeof l.source === "object" ? idOf(l.source) : String(l.source);
      const t = typeof l.target === "object" ? idOf(l.target) : String(l.target);
      const ms = safeDateMs(l);
      const timeOk = ms == null ? true : ms <= cut;
      return okNodes.has(String(s)) && okNodes.has(String(t)) && timeOk;
    });

    return {
      nodes: nodes.filter((n) => okNodes.has(idOf(n))),
      links: linksF,
    };
  }, [graph, replayOn, replayT]);

  useEffect(() => {
    if (!replayOn) return;
    const id = setInterval(() => {
      setReplayT((v) => (v >= 1 ? 1 : Number((v + 0.01).toFixed(2))));
    }, 120);
    return () => clearInterval(id);
  }, [replayOn]);

  // -----------------------------
  // Node/link coloring
  // -----------------------------
  const getNodeColor = (node) => {
    const c = communities.get(idOf(node)) || 0;
    const isFake = String(node.label || "").toUpperCase() === "FAKE";

    if (c) {
      const hue = (c * 37) % 360;
      return `hsl(${hue} 75% ${isFake ? "60%" : "55%"})`;
    }
    return isFake ? "#ff3355" : "#22c55e";
  };

  const getLinkColor = (link) => {
    const s = clamp01(Number(link.score || 0));
    const a = 0.12 + s * 0.6;
    return `rgba(148,163,184,${a})`;
  };

  // -----------------------------
  // Load all APIs
  // -----------------------------
  const loadAll = async () => {
    try {
      setErr("");
      setLoading(true);

      const s = await axios.get(`${API}/stats`);
      const sp = await axios.get(`${API}/top-spreaders?limit=10`);
      const d = await axios.get(`${API}/propagation-depth?limit=15&max_hops=6`);
      const tl = await axios.get(`${API}/top-fake-links?limit=10`);
      const ip = await axios.get(`${API}/influential-posts?limit=10`);

      const g = await axios.get(`${API}/graph`, {
        params: {
          limit: graphLimit,
          min_score: minScore,
          platform: platformFilter || undefined,
          fake_only: fakeOnly,
        },
      });

      setStats(s.data);
      setSpreaders(sp.data || []);
      setDepth(d.data || []);
      setTopLinks(tl.data || []);
      setInfluPosts(ip.data || []);
      setGraph(g.data || { nodes: [], links: [] });

      setLastUpdated(new Date());
    } catch (e) {
      setErr(e?.message || "API error");
    } finally {
      setLoading(false);
    }
  };

  const runNow = async () => {
    try {
      setErr("");
      setLoading(true);
      await axios.post(`${API}/run-now`);
      await loadAll();
    } catch (e) {
      setErr(e?.message || "Run failed");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line
  }, [graphLimit, platformFilter, fakeOnly, minScore]);

  useEffect(() => {
    if (!autoRefresh) return;
    const t = setInterval(() => loadAll(), 5 * 60 * 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line
  }, [autoRefresh, graphLimit, platformFilter, fakeOnly, minScore]);

  // -----------------------------
  // Graph spacing improvements
  // -----------------------------
  useEffect(() => {
    if (!fgRef.current) return;
    try {
      fgRef.current.d3Force("charge")?.strength(-280);
      fgRef.current.d3Force("link")?.distance(175);
      fgRef.current.d3VelocityDecay?.(0.25);
      fgRef.current.zoom?.(0.95, 300);
    } catch (_) {}
  }, [graphReplay]);

  // -----------------------------
  // Selected node metrics
  // -----------------------------
  const selectedMetrics = useMemo(() => {
    if (!selectedNode) return null;
    const sid = idOf(selectedNode);
    return {
      infl: influence.influenceScore.get(sid),
      risk: influence.riskScore.get(sid),
      deg: influence.deg.get(sid),
      out: influence.out.get(sid),
      community: communities.get(sid),
    };
  }, [selectedNode, influence, communities]);

  return (
    <div className="min-h-screen bg-[#070A12] text-slate-100">
      <style>{`
        @keyframes shimmer {
          0% { transform: translateX(-120%); opacity: .0; }
          15% { opacity: .35; }
          50% { opacity: .25; }
          100% { transform: translateX(120%); opacity: .0; }
        }
        .shimmer::after{
          content:"";
          position:absolute;
          inset:-40px;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,.10), transparent);
          transform: translateX(-120%);
          animation: shimmer 4.8s ease-in-out infinite;
          pointer-events:none;
        }
        @keyframes pulseGlow {
          0%, 100% { opacity: .22; }
          50% { opacity: .45; }
        }
        .pulseGlow{
          animation: pulseGlow 2.2s ease-in-out infinite;
        }
        @keyframes slideIn {
          from { transform: translateX(100%); opacity: 0.7; }
          to { transform: translateX(0%); opacity: 1; }
        }
        .slideIn { animation: slideIn .22s ease-out; }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .fadeIn { animation: fadeIn .16s ease-out; }
      `}</style>

      {/* Top bar */}
      <div className="sticky top-0 z-20 border-b border-white/10 bg-[#0B1020]/80 backdrop-blur">
        <div className="mx-auto max-w-7xl px-5 py-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-xl font-semibold text-slate-100">
                Fake News & Hoax Propagation
              </h1>
              <p className="mt-1 text-xs text-slate-400">
                Neo4j graph + hourly fetch + ML classification
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={loadAll}
                className="relative shimmer inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-slate-200 shadow-sm hover:bg-white/10 hover:border-white/20 transition"
              >
                <RefreshCcw className="h-4 w-4" />
                Refresh
              </button>

              <button
                onClick={runNow}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/20 border border-emerald-400/30 px-3 py-2 text-sm font-medium text-emerald-200 shadow-sm hover:bg-emerald-500/25 hover:border-emerald-300/40 transition"
              >
                <PlayCircle className="h-4 w-4" />
                Run pipeline now
              </button>

              <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 shadow-sm hover:border-white/20 transition">
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  onChange={(e) => setAutoRefresh(e.target.checked)}
                />
                Auto refresh
              </label>

              <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 shadow-sm hover:border-white/20 transition">
                Graph nodes:
                <select
                  className="ml-2 rounded-md border border-white/10 bg-[#070A12] px-2 py-1 text-sm"
                  value={graphLimit}
                  onChange={(e) => setGraphLimit(Number(e.target.value))}
                >
                  <option value={80}>80</option>
                  <option value={120}>120</option>
                  <option value={200}>200</option>
                  <option value={400}>400</option>
                </select>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div className="text-xs text-slate-400">
              {lastUpdated
                ? `Last updated: ${lastUpdated.toLocaleString()}`
                : "Last updated: -"}
            </div>

            {loading ? (
              <div className="inline-flex items-center gap-2 text-xs text-slate-400">
                <span className="h-2 w-2 rounded-full bg-slate-500 pulseGlow" />
                Loading…
              </div>
            ) : null}

            {err ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                <AlertTriangle className="h-4 w-4" />
                {err}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Main */}
      <div className="mx-auto max-w-7xl px-5 py-6">
        {/* KPI cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <StatCard
            title="Total Posts"
            value={stats ? stats.total_posts : "-"}
            icon={Activity}
            sub="All ingested posts"
          />
          <StatCard
            title="Fake Posts"
            value={stats ? stats.fake_posts : "-"}
            icon={AlertTriangle}
            tone="danger"
            sub="Classified as FAKE"
          />
          <StatCard
            title="Real Posts"
            value={stats ? stats.real_posts : "-"}
            icon={CheckCircle2}
            tone="success"
            sub="Classified as REAL"
          />
        </div>

        {/* NEW: Text Prediction Panel */}
        <div className="mt-6">
          <Panel
            title="News Text Prediction"
            subtitle="Type or paste a news statement to check whether it is fake or real"
            right={
              <div className="inline-flex items-center gap-2 text-xs text-slate-400">
                <FileText className="h-4 w-4" /> Text Classifier
              </div>
            }
          >
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-9">
                <textarea
                  rows={5}
                  value={newsText}
                  onChange={(e) => setNewsText(e.target.value)}
                  placeholder="Enter news text here..."
                  className="w-full rounded-2xl border border-white/10 bg-[#070A12] p-4 text-sm text-slate-200 outline-none placeholder:text-slate-500 transition focus:border-cyan-400/40"
                />
              </div>

              <div className="lg:col-span-3 flex flex-col justify-between gap-3">
                <button
                  onClick={checkNewsPrediction}
                  disabled={predictionLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-cyan-400/20 bg-cyan-500/10 px-4 py-3 text-sm font-medium text-cyan-200 shadow-sm hover:bg-cyan-500/15 hover:border-cyan-300/30 transition disabled:opacity-60"
                >
                  <Search className="h-4 w-4" />
                  {predictionLoading ? "Checking..." : "Check News"}
                </button>

                <button
                  onClick={() => {
                    setNewsText("");
                    setPredictionResult("");
                    setPredictionError("");
                  }}
                  className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-slate-200 hover:bg-white/10 hover:border-white/20 transition"
                >
                  Clear
                </button>
              </div>
            </div>

            {predictionError ? (
              <div className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {predictionError}
              </div>
            ) : null}

            {predictionResult ? (
              <div
                className={`mt-4 rounded-2xl border px-4 py-4 ${
                  String(predictionResult).toUpperCase() === "FAKE"
                    ? "border-red-500/30 bg-[#1A0B10] text-red-200"
                    : "border-emerald-400/30 bg-[#071613] text-emerald-200"
                }`}
              >
                <p className="text-xs opacity-80">Prediction Result</p>
                <p className="mt-1 text-xl font-semibold">
                  {String(predictionResult).toUpperCase()}
                </p>
              </div>
            ) : null}
          </Panel>
        </div>

        {/* Filters */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#0B1020] p-4 transition hover:border-white/20">
            <p className="text-xs text-slate-400 mb-2">Platform</p>
            <select
              className="w-full rounded-xl border border-white/10 bg-[#070A12] p-2 text-slate-200"
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
            >
              <option value="">All Platforms</option>
              <option value="mastodon">Mastodon</option>
              <option value="reddit">Reddit</option>
              <option value="telegram">Telegram</option>
            </select>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0B1020] p-4 transition hover:border-white/20">
            <p className="text-xs text-slate-400 mb-2">Fake Only</p>
            <label className="flex items-center gap-2 text-slate-200">
              <input
                type="checkbox"
                checked={fakeOnly}
                onChange={(e) => setFakeOnly(e.target.checked)}
              />
              Show only FAKE sources
            </label>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0B1020] p-4 md:col-span-2 transition hover:border-white/20">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-400">Min Similarity</p>
              <p className="text-xs text-slate-300">{minScore.toFixed(2)}</p>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={minScore}
              onChange={(e) => setMinScore(parseFloat(e.target.value))}
              className="w-full mt-3"
            />
            <p className="mt-2 text-[11px] text-slate-400">
              Higher score = fewer, stronger propagation links
            </p>
          </div>
        </div>

        {/* Timeline controls */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 hover:border-white/20 transition">
            <input
              type="checkbox"
              checked={replayOn}
              onChange={(e) => {
                setReplayOn(e.target.checked);
                setReplayT(0);
              }}
              disabled={!hasTimelineData}
            />
            Timeline Replay
          </label>

          {replayOn ? (
            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 hover:border-white/20 transition">
              Replay: {(replayT * 100).toFixed(0)}%
              <input
                className="ml-3 align-middle"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={replayT}
                onChange={(e) => setReplayT(parseFloat(e.target.value))}
              />
            </div>
          ) : null}

          {!hasTimelineData ? (
            <div className="text-xs text-slate-400">
              Timeline replay needs timestamps in /api/graph (node.created_at / node.timestamp).
            </div>
          ) : null}
        </div>

        {/* MAIN LAYOUT */}
        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* LEFT MAIN AREA */}
          <div className="lg:col-span-8 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Panel title="Fake vs Real" subtitle="Distribution from ML classifier">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie dataKey="value" data={pieData} outerRadius={90} />
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              <Panel title="Top Fake Spreaders" subtitle="Users posting most FAKE posts">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={spreaderChart}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="user" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="fake_posts" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>

            <Panel
              title="Propagation Graph"
              subtitle="SIMILAR_TEXT edges (Drag nodes, zoom, pan)"
              right={
                <div className="inline-flex items-center gap-2 text-xs text-slate-400">
                  <Users className="h-4 w-4" /> Nodes: {graphReplay.nodes?.length || 0} | Links:{" "}
                  {graphReplay.links?.length || 0}
                </div>
              }
            >
              <div className="h-[560px] overflow-hidden rounded-2xl border border-white/10 bg-[#070A12]">
                <ForceGraph2D
                  ref={fgRef}
                  graphData={graphReplay}
                  nodeLabel={(node) =>
                    `${node.label} | ${node.platform}\n${(node.text || "").slice(0, 120)}`
                  }
                  nodeColor={getNodeColor}
                  nodeRelSize={6}
                  nodeVal={(node) => {
                    const r = influence.riskScore.get(idOf(node)) || 0.1;
                    return 1 + r * 10;
                  }}
                  linkWidth={(link) => Math.max(1, (link.score || 0) * 2)}
                  linkColor={getLinkColor}
                  linkDirectionalArrowLength={12}
                  linkDirectionalArrowRelPos={0.85}
                  linkDirectionalParticles={3}
                  linkDirectionalParticleWidth={() => 2}
                  linkDirectionalParticleSpeed={(link) => 0.002 + (link.score || 0) * 0.01}
                  onNodeClick={(node) => setSelectedNode(node)}
                  linkCanvasObject={(link, ctx, globalScale) => {
                    const start = link.source;
                    const end = link.target;
                    if (!start || !end) return;

                    const x = start.x,
                      y = start.y;
                    const tx = end.x,
                      ty = end.y;

                    const score = clamp01(Number(link.score || 0));
                    const pulseT = (tick % 220) / 220;

                    const px = x + (tx - x) * pulseT;
                    const py = y + (ty - y) * pulseT;

                    ctx.beginPath();
                    ctx.arc(px, py, 2.9 / globalScale, 0, 2 * Math.PI, false);
                    ctx.fillStyle =
                      score > 0.6 ? "rgba(255,51,85,0.92)" : "rgba(34,197,94,0.92)";
                    ctx.fill();
                  }}
                />
              </div>

              <div className="mt-3 text-xs text-slate-400">
                Tip: Increase “Graph nodes” and keep “Min Similarity” between 0.25–0.5 for clearer arrows.
              </div>

              {selectedNode && (
                <div className="fixed right-0 top-0 h-full w-[420px] bg-[#0B1020] border-l border-white/10 shadow-2xl p-5 overflow-auto z-40 fadeIn">
                  <button
                    className="mb-4 text-sm text-rose-200 hover:text-rose-100 transition"
                    onClick={() => setSelectedNode(null)}
                  >
                    Close
                  </button>

                  <h3 className="text-lg font-bold mb-1 text-slate-100">
                    {String(selectedNode.label || "").toUpperCase()}
                  </h3>

                  <p className="text-sm text-slate-400 mb-2">
                    Platform: {selectedNode.platform || "-"} | Post ID:{" "}
                    {String(selectedNode.id).slice(0, 16)}
                  </p>

                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="text-xs text-slate-400">Text</p>
                    <p className="mt-2 text-sm whitespace-pre-wrap text-slate-200">
                      {selectedNode.text || "-"}
                    </p>
                  </div>

                  <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="text-xs text-slate-400">Graph Signals</p>
                    <div className="mt-2 grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-[11px] text-slate-400">Influence</p>
                        <p className="text-lg font-semibold text-slate-100">
                          {selectedMetrics?.infl != null ? selectedMetrics.infl.toFixed(2) : "-"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400">Risk</p>
                        <p className="text-lg font-semibold text-rose-200">
                          {selectedMetrics?.risk != null ? selectedMetrics.risk.toFixed(2) : "-"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400">Degree</p>
                        <p className="text-sm text-slate-200">{selectedMetrics?.deg ?? "-"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400">Out</p>
                        <p className="text-sm text-slate-200">{selectedMetrics?.out ?? "-"}</p>
                      </div>
                    </div>

                    <div className="mt-3">
                      <p className="text-[11px] text-slate-400">Community</p>
                      <p className="text-sm text-slate-200">{selectedMetrics?.community ?? "-"}</p>
                    </div>

                    <button
                      className="mt-4 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 hover:bg-white/10 hover:border-white/20 transition"
                      onClick={() => openPost(String(selectedNode.id))}
                    >
                      Open Post Details (Animated)
                    </button>
                  </div>
                </div>
              )}
            </Panel>
          </div>

          {/* RIGHT SIDEBAR */}
          <div className="lg:col-span-4">
            <div className="lg:sticky lg:top-[96px]">
              <div
                className="grid grid-cols-1 gap-4 min-h-0"
                style={{ height: "calc(120vh - 0px)" }}
              >
                <Panel
                  title="Influential Posts"
                  subtitle="High out-degree propagation sources (click)"
                  right={
                    <div className="inline-flex items-center gap-2 text-xs text-slate-400">
                      <Flame className="h-4 w-4" /> Out-degree
                    </div>
                  }
                  bodyClassName="overflow-auto min-h-0"
                >
                  <div className="space-y-2 pr-1">
                    {(influPosts || []).slice(0, 40).map((x, idx) => (
                      <div
                        key={idx}
                        onClick={() => openPost(x.post_id)}
                        className="group cursor-pointer rounded-xl border border-white/10 bg-white/5 px-3 py-2 hover:bg-white/10 hover:border-white/20 transition"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-sm text-slate-200">{String(x.post_id).slice(0, 12)}</p>
                          <p className="text-xs text-slate-400">{String(x.platform || "")}</p>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          out_degree: <span className="text-slate-200">{x.out_degree}</span>
                        </p>
                        <div className="mt-2 h-[2px] w-0 bg-gradient-to-r from-cyan-400/40 to-fuchsia-400/40 transition-all duration-300 group-hover:w-full" />
                      </div>
                    ))}
                    {(!influPosts || influPosts.length === 0) && (
                      <p className="text-sm text-slate-400">No influential posts yet.</p>
                    )}
                  </div>
                </Panel>

                <Panel
                  title="Longest Chains"
                  subtitle="Top depth paths (click source)"
                  right={
                    <div className="inline-flex items-center gap-2 text-xs text-slate-400">
                      <Network className="h-4 w-4" /> Depth
                    </div>
                  }
                  bodyClassName="overflow-auto min-h-0"
                >
                  <div className="space-y-3 pr-1">
                    {longestChains.length === 0 ? (
                      <p className="text-sm text-slate-400">
                        No chains found yet. Increase graph nodes or rebuild SIMILAR_TEXT.
                      </p>
                    ) : (
                      longestChains.map((x, idx) => (
                        <div
                          key={idx}
                          onClick={() => openPost(x.source)}
                          className="group cursor-pointer rounded-xl border border-white/10 bg-white/5 px-3 py-2 hover:bg-white/10 hover:border-white/20 transition"
                        >
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold text-slate-100">Depth {x.depth}</p>
                            <p className="text-xs text-slate-400">
                              {String(x.source).slice(0, 8)} → {String(x.target).slice(0, 8)}
                            </p>
                          </div>

                          {x.path_nodes ? (
                            <p className="mt-1 text-[11px] text-slate-400 break-all">
                              Path: {x.path_nodes.slice(0, 8).join(" → ")}
                              {x.path_nodes.length > 8 ? " ..." : ""}
                            </p>
                          ) : null}

                          <div className="mt-2 h-[2px] w-0 bg-gradient-to-r from-emerald-400/40 to-cyan-400/40 transition-all duration-300 group-hover:w-full" />
                        </div>
                      ))
                    )}
                  </div>
                </Panel>

                <Panel
                  title="Top Fake Links"
                  subtitle="URLs most associated with FAKE posts"
                  right={
                    <div className="inline-flex items-center gap-2 text-xs text-slate-400">
                      <LinkIcon className="h-4 w-4" /> Links
                    </div>
                  }
                  bodyClassName="overflow-auto min-h-0"
                >
                  <div className="space-y-2 pr-1">
                    {(topLinks || []).slice(0, 40).map((x, idx) => (
                      <div
                        key={idx}
                        className="group rounded-xl border border-white/10 bg-white/5 px-3 py-2 hover:bg-white/10 hover:border-white/20 transition"
                      >
                        <p className="text-xs text-slate-200 break-all">
                          {String(x.url || "").slice(0, 220)}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Fake count: <span className="text-slate-200">{x.fake_count}</span>
                        </p>
                        <div className="mt-2 h-[2px] w-0 bg-gradient-to-r from-rose-400/40 to-fuchsia-400/40 transition-all duration-300 group-hover:w-full" />
                      </div>
                    ))}
                    {(!topLinks || topLinks.length === 0) && (
                      <p className="text-sm text-slate-400">No URL links found.</p>
                    )}
                  </div>
                </Panel>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Animated Post Details Drawer */}
      {selectedPostId ? (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/60 fadeIn" onClick={closePost} />

          <div className="absolute right-0 top-0 h-full w-[460px] bg-[#0B1020] border-l border-white/10 shadow-2xl p-5 overflow-auto">
            <div className="slideIn">
              <button
                className="mb-4 text-sm text-rose-200 hover:text-rose-100 transition"
                onClick={closePost}
              >
                Close
              </button>

              <h3 className="text-lg font-bold text-slate-100">Post Details</h3>

              {postLoading ? (
                <p className="mt-4 text-sm text-slate-400">Loading…</p>
              ) : postErr ? (
                <p className="mt-4 text-sm text-rose-200">{postErr}</p>
              ) : postDetails ? (
                <>
                  <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="text-xs text-slate-400">Post ID</p>
                    <p className="text-sm text-slate-200">{postDetails.post_id}</p>

                    <div className="mt-2 grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-xs text-slate-400">Platform</p>
                        <p className="text-sm text-slate-200">{postDetails.platform || "-"}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400">Label</p>
                        <p className="text-sm text-slate-200">
                          {String(postDetails.label || "-").toUpperCase()}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2">
                      <p className="text-xs text-slate-400">Created</p>
                      <p className="text-sm text-slate-200">
                        {typeof postDetails.created_at === "string"
                          ? postDetails.created_at
                          : postDetails.created_at
                          ? JSON.stringify(postDetails.created_at)
                          : "-"}
                      </p>
                    </div>

                    <div className="mt-2">
                      <p className="text-xs text-slate-400">User</p>
                      <p className="text-sm text-slate-200">{postDetails.user_id || "-"}</p>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="text-xs text-slate-400">Text</p>
                    <p className="mt-2 text-sm whitespace-pre-wrap text-slate-200">
                      {postDetails.text || "-"}
                    </p>
                  </div>

                  <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="text-xs text-slate-400">URLs</p>
                    {postDetails.urls?.length ? (
                      <ul className="mt-2 space-y-2">
                        {postDetails.urls.slice(0, 10).map((u, i) => (
                          <li key={i} className="text-xs text-slate-200 break-all">
                            {u}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-slate-400">No URLs</p>
                    )}
                  </div>

                  <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="text-xs text-slate-400">Propagation (Out Neighbors)</p>
                    {postDetails.out_neighbors?.length ? (
                      <div className="mt-2 space-y-2">
                        {postDetails.out_neighbors.slice(0, 12).map((n, i) => (
                          <div
                            key={i}
                            className="cursor-pointer rounded-lg border border-white/10 bg-black/20 p-2 hover:bg-white/10 hover:border-white/20 transition"
                            onClick={() => openPost(n.post_id)}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs text-slate-200">
                                {String(n.post_id).slice(0, 14)}
                              </span>
                              <span className="text-[11px] text-slate-400">{n.platform}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] text-slate-400">
                                {String(n.label || "").toUpperCase()}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                score: {Number(n.score || 0).toFixed(2)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-slate-400">No out neighbors</p>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}