import os, json, re
from datetime import datetime
import requests
import pandas as pd
from dotenv import load_dotenv
from src.utils.paths import RAW_DIR, ensure_dirs

load_dotenv()
BASE_URL = os.getenv("MASTODON_BASE_URL", "").strip().rstrip("/")
ACCESS_TOKEN = os.getenv("MASTODON_ACCESS_TOKEN", "").strip()

def strip_html(html_text: str) -> str:
    if not html_text:
        return ""
    clean = re.sub(r"<.*?>", " ", html_text)
    clean = re.sub(r"\s+", " ", clean).strip()
    return clean

def fetch_hashtag_timeline(tag="news", per_page=40, total=200):
    """
    Fetch many posts for a hashtag using pagination (max_id).
    per_page max usually 40. total is how many you want overall.
    """
    if not BASE_URL or not ACCESS_TOKEN:
        raise ValueError("Missing MASTODON_BASE_URL or MASTODON_ACCESS_TOKEN in .env")

    url = f"{BASE_URL}/api/v1/timelines/tag/{tag}"
    headers = {"Authorization": f"Bearer {ACCESS_TOKEN}"}

    all_statuses = []
    max_id = None

    while len(all_statuses) < total:
        params = {"limit": per_page}
        if max_id:
            params["max_id"] = max_id

        r = requests.get(url, headers=headers, params=params, timeout=30)
        r.raise_for_status()
        batch = r.json()

        if not batch:
            break  # no more posts available

        all_statuses.extend(batch)

        # next page: use the last status id as max_id
        max_id = batch[-1].get("id")

        # safety stop to prevent infinite loop
        if not max_id:
            break

    return all_statuses[:total]

def normalize(statuses):
    rows = []
    for s in statuses:
        acc = s.get("account") or {}
        rows.append({
            "post_id": s.get("id"),
            "platform": "mastodon",
            "author": acc.get("acct"),
            "created_utc": s.get("created_at"),
            "text": strip_html(s.get("content", "")),
            "url": s.get("url"),
            "replies_count": s.get("replies_count"),
            "reblogs_count": s.get("reblogs_count"),
            "favourites_count": s.get("favourites_count"),
            "language": s.get("language"),
            "in_reply_to_id": s.get("in_reply_to_id"),
            "reblog_of_id": (s.get("reblog") or {}).get("id") if s.get("reblog") else None,
        })
    return rows

def save(tag, raw_statuses, rows):
    today = datetime.now().strftime("%Y-%m-%d")
    out_dir = RAW_DIR / "mastodon"
    out_dir.mkdir(parents=True, exist_ok=True)

    json_path = out_dir / f"{today}_mastodon_tag_{tag}.json"
    csv_path = out_dir / f"{today}_mastodon_tag_{tag}.csv"

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(raw_statuses, f, ensure_ascii=False, indent=2)

    pd.DataFrame(rows).to_csv(csv_path, index=False, encoding="utf-8")
    print("✅ Saved:", json_path)
    print("✅ Saved:", csv_path)
    print("Total posts:", len(rows))

if __name__ == "__main__":
    ensure_dirs()
    tag = "news"  # try: "breaking", "india", "politics"
    raw = fetch_hashtag_timeline(tag=tag, per_page=40, total=200)
    rows = normalize(raw)
    save(tag, raw, rows)