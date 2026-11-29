import re
from pathlib import Path
import pandas as pd

from src.utils.paths import RAW_DIR, PROCESSED_DIR, ensure_dirs


def clean_text(text: str) -> str:
    """Simple cleaning for ML."""
    if not isinstance(text, str):
        return ""
    text = text.lower()
    text = re.sub(r"http\S+|www\S+", " ", text)          # remove urls
    text = re.sub(r"[^a-z0-9\s]", " ", text)             # remove special chars
    text = re.sub(r"\s+", " ", text).strip()             # extra spaces
    return text


def load_latest_mastodon_csv() -> Path:
    """Pick the latest mastodon CSV file from data/raw/mastodon/"""
    folder = RAW_DIR / "mastodon"
    csv_files = sorted(folder.glob("*.csv"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not csv_files:
        raise FileNotFoundError("No mastodon CSV files found in data/raw/mastodon/")
    return csv_files[0]


def unify_and_clean():
    ensure_dirs()
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

    latest_file = load_latest_mastodon_csv()
    df = pd.read_csv(latest_file)

    # Ensure required columns exist (safe default)
    required_cols = ["post_id", "platform", "author", "created_utc", "text", "url"]
    for c in required_cols:
        if c not in df.columns:
            df[c] = None

    # Keep only important columns
    df_unified = df[required_cols].copy()

    # Save unified (raw text still)
    unified_path = PROCESSED_DIR / "unified_posts.csv"
    df_unified.to_csv(unified_path, index=False, encoding="utf-8")

    # Clean
    df_unified["clean_text"] = df_unified["text"].fillna("").apply(clean_text)

    # Remove empty clean_text rows
    df_clean = df_unified[df_unified["clean_text"].str.len() > 0].copy()

    clean_path = PROCESSED_DIR / "unified_posts_clean.csv"
    df_clean.to_csv(clean_path, index=False, encoding="utf-8")

    print("✅ Unified saved :", unified_path)
    print("✅ Cleaned saved :", clean_path)
    print("Total unified rows:", len(df_unified))
    print("Total cleaned rows:", len(df_clean))


if __name__ == "__main__":
    unify_and_clean()
