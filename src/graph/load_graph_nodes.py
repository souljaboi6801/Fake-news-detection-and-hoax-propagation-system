import os
import pandas as pd
from neo4j import GraphDatabase
from dotenv import load_dotenv

load_dotenv()

CSV_PATH = "data/outputs/graph_ready_multi_bert.csv"

URI = os.getenv("NEO4J_URI", "bolt://localhost:7687")
USER = os.getenv("NEO4J_USER", "neo4j")
PASSWORD = os.getenv("NEO4J_PASS", "")
DB = os.getenv("NEO4J_DB", "neo4j")


def main():
    print("📂 Reading CSV:", CSV_PATH)
    df = pd.read_csv(CSV_PATH)

    required = [
        "post_id", "platform", "author", "created_utc", "text",
        "url", "pred_label_text", "pred_confidence_fake", "pred_confidence_real"
    ]
    for c in required:
        if c not in df.columns:
            raise ValueError(f"Missing column in CSV: {c}")

    df = df.dropna(subset=["post_id", "text"]).copy()
    df["post_id"] = df["post_id"].astype(str)

    driver = GraphDatabase.driver(URI, auth=(USER, PASSWORD))
    driver.verify_connectivity()
    print("✅ Connected to Neo4j Desktop")

    with driver.session(database=DB) as session:
        # Constraints
        session.run("CREATE CONSTRAINT IF NOT EXISTS FOR (p:Post) REQUIRE p.post_id IS UNIQUE")
        session.run("CREATE CONSTRAINT IF NOT EXISTS FOR (u:User) REQUIRE u.user_id IS UNIQUE")
        session.run("CREATE CONSTRAINT IF NOT EXISTS FOR (l:Link) REQUIRE l.url IS UNIQUE")
        print("✅ Constraints created")

        # Posts
        session.run(
            """
            UNWIND $rows AS row
            MERGE (p:Post {post_id: row.post_id})
            SET p.platform = row.platform,
                p.author = row.author,
                p.created_utc = row.created_utc,
                p.text = row.text,
                p.pred_label = row.pred_label_text,
                p.fake_score = row.pred_confidence_fake,
                p.real_score = row.pred_confidence_real
            """,
            rows=df.to_dict("records"),
        )
        print("✅ Posts loaded")

        # Users + POSTED
        session.run(
            """
            UNWIND $rows AS row
            MERGE (u:User {user_id: row.author})
            MERGE (p:Post {post_id: row.post_id})
            MERGE (u)-[:POSTED]->(p)
            """,
            rows=df[["author", "post_id"]].to_dict("records"),
        )
        print("✅ Users + POSTED loaded")

        # URLs + HAS_URL
        url_rows = []
        for _, r in df.iterrows():
            u = r.get("url", "")
            if pd.notna(u) and str(u).strip():
                url_rows.append({"post_id": r["post_id"], "url": str(u).strip().lower()})

        if url_rows:
            session.run(
                """
                UNWIND $rows AS row
                MATCH (p:Post {post_id: row.post_id})
                MERGE (l:Link {url: row.url})
                MERGE (p)-[:HAS_URL]->(l)
                """,
                rows=url_rows,
            )
            print("✅ Links + HAS_URL loaded")
        else:
            print("⚠ No URLs found (skipping Link nodes)")

        # SAME_URL_AS (propagation base)
        session.run(
            """
            MATCH (p1:Post)-[:HAS_URL]->(l:Link)<-[:HAS_URL]-(p2:Post)
            WHERE p1.post_id < p2.post_id
            MERGE (p1)-[:SAME_URL_AS]->(p2)
            """
        )
        print("✅ SAME_URL_AS edges created")

    driver.close()
    print("🎉 Graph load completed!")


if __name__ == "__main__":
    main()