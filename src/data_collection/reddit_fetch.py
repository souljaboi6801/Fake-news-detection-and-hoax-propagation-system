import os
import json
import time
import hashlib
from datetime import datetime
import requests
import pandas as pd
from dotenv import load_dotenv

load_dotenv()

RAPIDAPI_KEY = os.getenv("RAPIDAPI_KEY")
RAPIDAPI_HOST = os.getenv("RAPIDAPI_HOST", "reddit34.p.rapidapi.com")

if not RAPIDAPI_KEY:
    raise ValueError("❌ Missing RAPIDAPI_KEY in .env")

BASE_URL = f"https://{RAPIDAPI_HOST}"
HEADERS = {
    "x-rapidapi-key": RAPIDAPI_KEY,
    "x-rapidapi-host": RAPIDAPI_HOST
}

RAW_DIR = "data/raw/reddit"
PROCESSED_DIR = "data/processed"
os.makedirs(RAW_DIR, exist_ok=True)
os.makedirs(PROCESSED_DIR, exist_ok=True)


def safe_hash(text: str) -> str:
    """Hash usernames to avoid storing PII."""
    if not text:
        return ""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def fetch_posts_by_subreddit(subreddit: str, sort: str = "new") -> dict:
    """
    RapidAPI endpoint from your screenshot:
    https://reddit34.p.rapidapi.com/getPostsBySubreddit?subreddit=memes&sort=new
    """
    endpoint = "/getPostsBySubreddit"
    params = {"subreddit": subreddit, "sort": sort}

    r = requests.get(BASE_URL + endpoint, headers=HEADERS, params=params, timeout=30)
    r.raise_for_status()
    return r.json()


def save_raw_json(data: dict, subreddit: str, sort: str) -> str:
    date_str = datetime.now().strftime("%Y-%m-%d")
    out_path = os.path.join(RAW_DIR, f"{date_str}_reddit_{subreddit}_{sort}.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"✅ Raw saved: {out_path}")
    return out_path


def extract_posts_to_rows(api_json: dict, subreddit: str) -> list[dict]:
    """
    RapidAPI response structure can differ.
    This function tries common patterns safely.

    We want: id, platform, text, created_at, author, url, meta_json
    """
    rows = []

    # Try to find the list of posts in common keys
    candidates = []
    if isinstance(api_json, dict):
        for key in ["data", "posts", "children"]:
            if key in api_json:
                candidates = api_json[key]
                break

    # If still empty, maybe response itself is a list
    if not candidates and isinstance(api_json, list):
        candidates = api_json

    # If still not list, fallback
    if not isinstance(candidates, list):
        candidates = []

    for item in candidates:
        # some APIs wrap post inside "data"
        post = item.get("data") if isinstance(item, dict) and "data" in item else item
        if not isinstance(post, dict):
            continue

        post_id = str(post.get("id") or post.get("name") or "")
        title = (post.get("title") or "").strip()
        body = (post.get("selftext") or post.get("body") or "").strip()

        # combine title + body as single text (best for your ML)
        text = (title + "\n" + body).strip() if body else title

        if not text:
            continue

        created = post.get("created_utc") or post.get("created") or ""
        author = post.get("author") or ""

        permalink = post.get("permalink") or ""
        url = post.get("url") or ""
        if permalink and not permalink.startswith("http"):
            url = "https://www.reddit.com" + permalink

        score = post.get("score", "")
        num_comments = post.get("num_comments", "")

        meta = {
            "subreddit": subreddit,
            "title": title,
            "score": score,
            "num_comments": num_comments,
            "raw_url": post.get("url", ""),
            "permalink": permalink,
        }

        rows.append({
            "id": post_id,
            "platform": "reddit",
            "text": text,
            "created_at": created,
            "author_hash": safe_hash(str(author)),
            "url": url,
            "meta_json": json.dumps(meta, ensure_ascii=False)
        })

    return rows


def save_processed_csv(rows: list[dict]) -> str:
    out_path = os.path.join(PROCESSED_DIR, "reddit_posts_clean.csv")
    df = pd.DataFrame(rows)

    # drop duplicates based on id + platform
    if not df.empty:
        df = df.drop_duplicates(subset=["id", "platform"], keep="first")

    df.to_csv(out_path, index=False, encoding="utf-8")
    print(f"✅ Processed saved: {out_path} | rows={len(df)}")
    return out_path


def main():
    # You can change these anytime
    SUBREDDITS = ["india", "worldnews", "news"]
    SORT = "new"  # "new" or "hot" or "top" (depends on API support)

    all_rows = []
    for sub in SUBREDDITS:
        try:
            print(f"\n📥 Fetching r/{sub} (sort={SORT}) ...")
            data = fetch_posts_by_subreddit(sub, SORT)
            save_raw_json(data, sub, SORT)

            rows = extract_posts_to_rows(data, sub)
            print(f"✅ Extracted rows from r/{sub}: {len(rows)}")
            all_rows.extend(rows)

            time.sleep(1)  # small delay to be safe

        except requests.HTTPError as e:
            print(f"❌ HTTP error for r/{sub}: {e}")
        except Exception as e:
            print(f"❌ Error for r/{sub}: {e}")

    save_processed_csv(all_rows)
    print("\n🎯 Done.")


if __name__ == "__main__":
    main()