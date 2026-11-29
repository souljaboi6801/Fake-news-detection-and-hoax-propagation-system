# Fake News Detection and Hoax Propagation System

An end-to-end system that **collects social media posts, classifies them as real or fake news with transformer models, and maps how hoaxes spread** through a Neo4j graph. An interactive React dashboard shows the results.

---

## Features

- **Live data collection**: pulls posts from Mastodon hashtag timelines (and Reddit via RapidAPI).
- **Text preprocessing**: unifies and cleans posts from different sources into one dataset.
- **Fake news classification**
  - Fine-tuned **DistilBERT** (multilingual) classifier for real-time predictions.
  - Baseline **TF-IDF + XGBoost** model trained on the ISOT Fake News dataset.
- **Hoax propagation graph**: loads users, posts and links into **Neo4j** and connects similar posts (TF-IDF cosine similarity) to trace how content spreads.
- **Automated pipeline**: runs every hour through APScheduler, or on demand from the API.
- **Analytics dashboard** (React + Tailwind + Recharts + force-graph):
  - Real/fake post statistics
  - Top fake-news spreaders and most-shared fake links
  - Influential posts and propagation depth
  - User risk scores
  - Interactive propagation network graph
  - "Check a news text" live prediction box

---

## Architecture

```
Mastodon / Reddit APIs
        │
        ▼
 src/data_collection  ──►  data/raw/
        │
        ▼
 src/preprocessing    ──►  data/processed/   (unified + cleaned posts)
        │
        ▼
 src/model            ──►  data/outputs/     (BERT predictions)
        │
        ▼
 src/graph            ──►  Neo4j  (User)-[:POSTED]->(Post)-[:HAS_URL]->(Link)
        │                         (Post)-[:SIMILAR_TO]->(Post)
        ▼
 api/app.py (FastAPI) ◄──►  ui/ (React dashboard)
```

## Project Structure

```
├── api/
│   └── app.py                     # FastAPI backend, BERT inference, scheduler
├── src/
│   ├── data_collection/           # Mastodon & Reddit fetchers
│   ├── preprocessing/             # Unify + clean raw posts
│   ├── model/                     # XGBoost training, BERT batch prediction
│   ├── graph/                     # Neo4j loaders & similarity edges
│   └── utils/paths.py             # Shared project paths
├── models/                        # Trained models (large weights not in repo)
├── data/                          # Datasets & outputs (not in repo)
├── ui/                            # React dashboard
├── main.py                        # Creates the data folder structure
├── requirements.txt
└── .env.example                   # Template for required environment variables
```

---

## Tech Stack

| Layer     | Tools |
|-----------|-------|
| ML / NLP  | PyTorch, Hugging Face Transformers (DistilBERT), scikit-learn, XGBoost, NLTK |
| Backend   | Python, FastAPI, APScheduler |
| Database  | Neo4j (graph database) |
| Frontend  | React, Tailwind CSS, Recharts, react-force-graph, Axios |
| Data      | Mastodon API, RapidAPI (Reddit), ISOT Fake News Dataset |

---

## Getting Started

### Prerequisites
- Python 3.10+
- Node.js 18+
- A running Neo4j instance (local or Neo4j Aura)
- A Mastodon access token (and optionally a RapidAPI key)

### 1. Clone and set up Python

```bash
git clone https://github.com/<your-username>/Fake-news-detection-and-hoax-propagation-system.git
cd Fake-news-detection-and-hoax-propagation-system

python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # macOS / Linux

pip install -r requirements.txt
pip install fastapi uvicorn torch transformers apscheduler joblib
python main.py                 # creates data/ folders
```

### 2. Configure environment variables

```bash
cp .env.example .env
```
Then fill in your own Mastodon, RapidAPI and Neo4j credentials in `.env`.

### 3. Add the models and dataset

The large files are not stored in this repository:

- **DistilBERT model**: put the fine-tuned model in `models/distilbert_multi_fake_news/` (`config.json`, tokenizer files, and `model.safetensors`).
- **ISOT dataset** (needed only to retrain XGBoost): download `True.csv` and `Fake.csv` from the [ISOT Fake News Dataset](https://www.uvic.ca/ecs/ece/isot/datasets/fake-news/index.php) and put them in `data/labeled/isot/`.

To retrain the baseline model:
```bash
python -m src.model.train_xgboost
```

### 4. Run the pipeline manually (optional)

```bash
python -m src.data_collection.mastodon_search
python -m src.preprocessing.unify_and_clean
python -m src.model.predict_mastodon_multi_bert
python -m src.graph.load_graph_nodes
python -m src.graph.build_similar_text_edges
```

### 5. Start the API

```bash
uvicorn api.app:app --reload
```
The API runs at `http://127.0.0.1:8000` and repeats the pipeline every hour.

### 6. Start the dashboard

```bash
cd ui
npm install
npm start
```
Open `http://localhost:3000`.

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET  | `/` | Health check |
| POST | `/api/predict-text` | Classify a news text as REAL or FAKE with a confidence score |
| POST | `/api/run-now` | Run the full pipeline immediately |
| GET  | `/api/stats` | Total, fake and real post counts |
| GET  | `/api/top-spreaders` | Users who posted the most fake posts |
| GET  | `/api/top-fake-links` | Most-shared links in fake posts |
| GET  | `/api/influential-posts` | Most connected or influential posts |
| GET  | `/api/propagation-depth` | Hoax propagation chain depth |
| GET  | `/api/post/{post_id}` | Details for one post |
| GET  | `/api/user-risk` | Risk scores for users |
| GET  | `/api/graph` | Nodes and edges for the propagation graph |

Example:
```bash
curl -X POST http://127.0.0.1:8000/api/predict-text \
  -H "Content-Type: application/json" \
  -d "{\"text\": \"Breaking: scientists confirm the moon is made of cheese\"}"
```

---

## Security Note

API keys and database credentials are read from a local `.env` file, which is git-ignored and never committed. Use `.env.example` as the template.

## License

This project was developed as a Final Year Project for academic purposes.
