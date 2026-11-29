import os
from neo4j import GraphDatabase
from dotenv import load_dotenv

# Load .env from project root
load_dotenv()

URI = os.getenv("NEO4J_URI")
USER = os.getenv("NEO4J_USER")
PASSWORD = os.getenv("NEO4J_PASS")
DATABASE = os.getenv("NEO4J_DB", "neo4j")


def main():
    print("🔌 Connecting to Neo4j Desktop...")
    print("URI:", URI)
    print("USER:", USER)
    print("DB:", DATABASE)

    if not all([URI, USER, PASSWORD]):
        raise ValueError("Missing Neo4j configuration in .env")

    driver = GraphDatabase.driver(URI, auth=(USER, PASSWORD))

    # Test connection
    driver.verify_connectivity()
    print("✅ Connected successfully to Neo4j Desktop!")

    with driver.session(database=DATABASE) as session:
        result = session.run("RETURN 'Neo4j Desktop Connected' AS message")
        record = result.single()
        print("✅ Query Success:", record["message"])

    driver.close()
    print("🎉 Test completed successfully!")


if __name__ == "__main__":
    main()