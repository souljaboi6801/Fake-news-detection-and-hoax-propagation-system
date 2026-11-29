import os
import re
import pandas as pd
from neo4j import GraphDatabase
from dotenv import load_dotenv
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

load_dotenv()

CSV_PATH = "data/outputs/graph_ready_multi_bert.csv"

URI = os.getenv("NEO4J_URI")
USER = os.getenv("NEO4J_USER")
PASS = os.getenv("NEO4J_PASS")
DB = os.getenv("NEO4J_DB", "neo4j")

# Tune these
TOP_K = 5              # edges per post
SIM_THRESHOLD = 0.35   # increase if too many edges


def clean_text(t: str) -> str:
    t = str(t).lower()
    t = re.sub(r"http\S+", " ", t)          # remove urls
    t = re.sub(r"#[\w_]+", " ", t)          # remove hashtags
    t = re.sub(r"[^a-z\s]", " ", t)         # keep only letters
    t = re.sub(r"\s+", " ", t).strip()
    return t


def main():
    print("📂 Reading CSV:", CSV_PATH)
    df = pd.read_csv(CSV_PATH)

    # Use only required columns
    df = df.dropna(subset=["post_id", "text"]).copy()
    df["post_id"] = df["post_id"].astype(str)
    df["clean"] = df["text"].apply(clean_text)

    # (Optional) Focus only FAKE posts to build fake propagation network
    # comment this if you want both fake+real edges
    df = df[df["pred_label_text"].astype(str).str.upper() == "FAKE"].copy()

    print("Posts used for similarity:", len(df))
    if len(df) < 2:
        print("⚠ Not enough posts to create edges.")
        return

    # TF-IDF
    vectorizer = TfidfVectorizer(stop_words="english", max_features=15000)
    X = vectorizer.fit_transform(df["clean"])

    # cosine similarity matrix
    sim = cosine_similarity(X)

    post_ids = df["post_id"].tolist()

    edges = []
    for i in range(len(post_ids)):
        # sort by similarity descending, skip itself
        sims = sim[i]
        idx_sorted = sims.argsort()[::-1]
        count = 0
        for j in idx_sorted:
            if i == j:
                continue
            score = float(sims[j])
            if score < SIM_THRESHOLD:
                break
            edges.append((post_ids[i], post_ids[j], score))
            count += 1
            if count >= TOP_K:
                break

    print("✅ Similar edges to create:", len(edges))

    driver = GraphDatabase.driver(URI, auth=(USER, PASS))
    driver.verify_connectivity()
    print("✅ Connected to Neo4j Desktop")

    # Write edges in batch
    batch_size = 500
    with driver.session(database=DB) as session:
        # create relationship type
        for k in range(0, len(edges), batch_size):
            batch = edges[k:k + batch_size]
            rows = [{"src": a, "dst": b, "score": s} for a, b, s in batch]
            session.run(
                """
                UNWIND $rows AS row
                MATCH (p1:Post {post_id: row.src})
                MATCH (p2:Post {post_id: row.dst})
                MERGE (p1)-[r:SIMILAR_TEXT]->(p2)
                SET r.score = row.score
                """,
                rows=rows
            )

    driver.close()
    print("🎉 SIMILAR_TEXT edges created successfully!")


if __name__ == "__main__":
    main()