# api/app.py

import os
import re
import subprocess
from typing import List, Dict, Any, Optional

import torch
from fastapi import HTTPException, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
from apscheduler.schedulers.background import BackgroundScheduler
from neo4j import GraphDatabase
from transformers import AutoTokenizer, AutoModelForSequenceClassification

from datetime import datetime, date, time
from neo4j.time import DateTime as Neo4jDateTime, Date as Neo4jDate, Time as Neo4jTime


# -----------------------------
# ENV + NEO4J
# -----------------------------
load_dotenv()

NEO4J_URI = os.getenv("NEO4J_URI", "bolt://localhost:7687")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASS = os.getenv("NEO4J_PASS", "")
NEO4J_DB = os.getenv("NEO4J_DB", "neo4j")

driver = GraphDatabase.driver(NEO4J_URI, auth=(NEO4J_USER, NEO4J_PASS))


# -----------------------------
# LOAD BERT MODEL
# -----------------------------
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BERT_MODEL_PATH = os.path.join(BASE_DIR, "models", "distilbert_multi_fake_news")

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

bert_model = None
bert_tokenizer = None

try:
    print(f"🔍 Loading BERT model from: {BERT_MODEL_PATH}")
    bert_tokenizer = AutoTokenizer.from_pretrained(BERT_MODEL_PATH)
    bert_model = AutoModelForSequenceClassification.from_pretrained(BERT_MODEL_PATH)
    bert_model.to(device)
    bert_model.eval()
    print("✅ BERT model loaded successfully")
except Exception as e:
    print(f"❌ Error loading BERT model: {e}")


# -----------------------------
# FASTAPI
# -----------------------------
app = FastAPI(title="Fake News Graph Dashboard API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# -----------------------------
# REQUEST MODEL
# -----------------------------
class NewsInput(BaseModel):
    text: str


# -----------------------------
# HELPERS
# -----------------------------
def jsonify_value(v):
    if isinstance(v, (Neo4jDateTime, Neo4jDate, Neo4jTime)):
        return str(v)
    if isinstance(v, (datetime, date, time)):
        return v.isoformat()
    if isinstance(v, dict):
        return {k: jsonify_value(val) for k, val in v.items()}
    if isinstance(v, (list, tuple)):
        return [jsonify_value(x) for x in v]
    return v


def run_cypher(query: str, params: Dict[str, Any] | None = None) -> List[Dict[str, Any]]:
    with driver.session(database=NEO4J_DB) as session:
        result = session.run(query, params or {})
        rows = [r.data() for r in result]
        return [jsonify_value(row) for row in rows]


def run_cmd(module_path: str):
    subprocess.run(["python", "-m", module_path], check=True)


def clean_text(text: str) -> str:
    text = text.strip()
    text = re.sub(r"\s+", " ", text)
    return text


# -----------------------------
# BERT PREDICTION
# -----------------------------
def predict_with_bert(text: str):
    if bert_model is None or bert_tokenizer is None:
        raise HTTPException(status_code=500, detail="BERT model not loaded")

    cleaned = clean_text(text)

    inputs = bert_tokenizer(
        cleaned,
        return_tensors="pt",
        truncation=True,
        padding=True,
        max_length=256
    )

    inputs = {k: v.to(device) for k, v in inputs.items()}

    with torch.no_grad():
        outputs = bert_model(**inputs)
        logits = outputs.logits
        probs = torch.softmax(logits, dim=1)
        pred_id = torch.argmax(probs, dim=1).item()
        confidence = float(probs[0][pred_id])

    # If labels are reversed, swap this line
    label = "REAL" if pred_id == 1 else "FAKE"

    return {
        "prediction": label,
        "confidence": round(confidence, 4),
        "predicted_class_id": pred_id
    }


# -----------------------------
# PIPELINE
# -----------------------------
def run_pipeline():
    try:
        print("\n⏳ Running pipeline...")

        run_cmd("src.data_collection.mastodon_search")
        run_cmd("src.preprocessing.unify_and_clean")
        run_cmd("src.model.predict_mastodon_multi_bert")
        run_cmd("src.graph.load_graph_nodes")
        run_cmd("src.graph.build_similar_text_edges")

        print("✅ Pipeline completed!")
        return {"ok": True, "message": "Pipeline completed"}

    except subprocess.CalledProcessError as e:
        print("❌ Pipeline failed (subprocess):", str(e))
        return {"ok": False, "message": f"Pipeline failed: {e}"}

    except Exception as e:
        print("❌ Pipeline failed:", str(e))
        return {"ok": False, "message": f"Pipeline failed: {e}"}


scheduler = BackgroundScheduler()
scheduler.add_job(run_pipeline, "interval", hours=1, id="hourly_pipeline", replace_existing=True)
scheduler.start()


@app.on_event("startup")
def startup():
    driver.verify_connectivity()
    print("✅ Neo4j Connected")
    if bert_model is not None and bert_tokenizer is not None:
        print("✅ BERT model and tokenizer loaded")
    else:
        print("⚠️ BERT model or tokenizer not loaded")


@app.on_event("shutdown")
def shutdown():
    driver.close()
    scheduler.shutdown(wait=False)


# -----------------------------
# API
# -----------------------------
@app.get("/")
def root():
    return {"status": "running", "service": "Fake News Graph Dashboard API"}


@app.post("/api/predict-text")
def predict_text(data: NewsInput):
    if not data.text.strip():
        raise HTTPException(status_code=400, detail="Empty input")
    return predict_with_bert(data.text)


@app.post("/api/run-now")
def run_now():
    return run_pipeline()


@app.get("/api/stats")
def stats():
    q = """
    MATCH (p:Post)
    RETURN
      count(p) AS total_posts,
      sum(CASE WHEN toUpper(p.pred_label)='FAKE' THEN 1 ELSE 0 END) AS fake_posts,
      sum(CASE WHEN toUpper(p.pred_label)='REAL' THEN 1 ELSE 0 END) AS real_posts
    """
    rows = run_cypher(q)
    return rows[0] if rows else {"total_posts": 0, "fake_posts": 0, "real_posts": 0}


@app.get("/api/top-spreaders")
def top_spreaders(limit: int = 10):
    q = """
    MATCH (u:User)-[:POSTED]->(p:Post)
    WHERE toUpper(p.pred_label) = 'FAKE'
    RETURN u.user_id AS user, count(p) AS fake_posts
    ORDER BY fake_posts DESC
    LIMIT $limit
    """
    return run_cypher(q, {"limit": limit})


@app.get("/api/top-fake-links")
def top_fake_links(limit: int = 10):
    q = """
    MATCH (p:Post)-[:HAS_URL]->(l:Link)
    WHERE toUpper(p.pred_label) = 'FAKE'
    RETURN l.url AS url, count(*) AS fake_count
    ORDER BY fake_count DESC
    LIMIT $limit
    """
    return run_cypher(q, {"limit": limit})


@app.get("/api/influential-posts")
def influential_posts(limit: int = 10):
    q = """
    MATCH (p:Post)-[r:SIMILAR_TEXT]->(q:Post)
    WITH p, count(r) AS out_degree
    RETURN p.post_id AS post_id, p.platform AS platform, out_degree
    ORDER BY out_degree DESC
    LIMIT $limit
    """
    return run_cypher(q, {"limit": limit})


@app.get("/api/propagation-depth")
def propagation_depth(limit: int = 10, max_hops: int = 6):
    q = f"""
    MATCH path=(p:Post)-[:SIMILAR_TEXT*1..{max_hops}]->(q:Post)
    WHERE toUpper(p.pred_label)='FAKE'
      AND p <> q
      AND all(n IN nodes(path) WHERE single(m IN nodes(path) WHERE m = n))
    RETURN
      p.post_id AS source,
      q.post_id AS target,
      length(path) AS depth,
      [n IN nodes(path) | n.post_id] AS path_nodes
    ORDER BY depth DESC
    LIMIT $limit
    """
    return run_cypher(q, {"limit": limit})


@app.get("/api/post/{post_id}")
def post_details(post_id: str, neighbor_limit: int = 15):
    q = """
    MATCH (p:Post {post_id: $post_id})
    OPTIONAL MATCH (u:User)-[:POSTED]->(p)
    OPTIONAL MATCH (p)-[:HAS_URL]->(l:Link)
    WITH p, u, collect(DISTINCT l.url) AS urls

    OPTIONAL MATCH (p)-[r1:SIMILAR_TEXT]->(out:Post)
    WITH p, u, urls, collect(DISTINCT {
      post_id: out.post_id,
      label: out.pred_label,
      platform: out.platform,
      score: r1.score
    })[0..$neighbor_limit] AS out_neighbors

    OPTIONAL MATCH (inp:Post)-[r2:SIMILAR_TEXT]->(p)
    WITH p, u, urls, out_neighbors, collect(DISTINCT {
      post_id: inp.post_id,
      label: inp.pred_label,
      platform: inp.platform,
      score: r2.score
    })[0..$neighbor_limit] AS in_neighbors

    RETURN
      p.post_id AS post_id,
      p.platform AS platform,
      p.pred_label AS label,
      p.text AS text,
      coalesce(p.created_at, p.timestamp, p.createdAt, p.time) AS created_at,
      u.user_id AS user_id,
      urls AS urls,
      out_neighbors AS out_neighbors,
      in_neighbors AS in_neighbors
    """
    rows = run_cypher(q, {"post_id": post_id, "neighbor_limit": neighbor_limit})
    if not rows:
        raise HTTPException(status_code=404, detail="Post not found")
    return rows[0]


@app.get("/api/user-risk")
def user_risk(limit: int = 15):
    q = """
    MATCH (u:User)-[:POSTED]->(p:Post)
    WITH u, count(p) AS total_posts,
         sum(CASE WHEN toUpper(p.pred_label)='FAKE' THEN 1 ELSE 0 END) AS fake_posts
    WHERE total_posts > 0
    WITH u.user_id AS user, total_posts, fake_posts,
         toFloat(fake_posts) / toFloat(total_posts) AS fake_ratio
    RETURN user, total_posts, fake_posts, fake_ratio
    ORDER BY fake_posts DESC
    LIMIT $limit
    """
    rows = run_cypher(q, {"limit": limit})

    if not rows:
        return []

    max_fake = max([r.get("fake_posts", 0) for r in rows] + [1])
    out = []
    for r in rows:
        fake_posts = r.get("fake_posts", 0) or 0
        risk = float(fake_posts) / float(max_fake) if max_fake else 0.0
        out.append({
            "user": r.get("user"),
            "total_posts": r.get("total_posts", 0),
            "fake_posts": fake_posts,
            "fake_ratio": float(r.get("fake_ratio", 0.0) or 0.0),
            "risk": float(risk),
        })
    return out


@app.get("/api/graph")
def graph(
    limit: int = 120,
    min_score: float = 0.0,
    platform: Optional[str] = None,
    fake_only: bool = False
):
    base = """
    MATCH (p:Post)-[r:SIMILAR_TEXT]->(q:Post)
    WHERE r.score >= $min_score
    """

    if platform:
        base += " AND p.platform = $platform "
    if fake_only:
        base += " AND toUpper(p.pred_label) = 'FAKE' "

    base += """
    RETURN
        p.post_id AS source,
        p.text AS source_text,
        p.platform AS source_platform,
        p.pred_label AS source_label,
        coalesce(p.created_at, p.timestamp, p.createdAt, p.time) AS source_time,

        r.score AS score,
        coalesce(r.created_at, r.timestamp, r.createdAt, r.time) AS edge_time,

        q.post_id AS target,
        q.text AS target_text,
        q.platform AS target_platform,
        q.pred_label AS target_label,
        coalesce(q.created_at, q.timestamp, q.createdAt, q.time) AS target_time
    LIMIT $limit
    """

    rows = run_cypher(
        base,
        {
            "limit": limit,
            "min_score": min_score,
            "platform": platform,
        }
    )

    nodes: Dict[str, Dict[str, Any]] = {}
    links: List[Dict[str, Any]] = []

    for r in rows:
        sid = r["source"]
        tid = r["target"]

        if sid not in nodes:
            nodes[sid] = {
                "id": sid,
                "text": r.get("source_text"),
                "platform": r.get("source_platform"),
                "label": r.get("source_label"),
                "timestamp": r.get("source_time"),
                "created_at": r.get("source_time"),
            }

        if tid not in nodes:
            nodes[tid] = {
                "id": tid,
                "text": r.get("target_text"),
                "platform": r.get("target_platform"),
                "label": r.get("target_label"),
                "timestamp": r.get("target_time"),
                "created_at": r.get("target_time"),
            }

        links.append({
            "source": sid,
            "target": tid,
            "score": r.get("score", 0.0),
            "timestamp": r.get("edge_time"),
            "created_at": r.get("edge_time"),
        })

    return {"nodes": list(nodes.values()), "links": links}