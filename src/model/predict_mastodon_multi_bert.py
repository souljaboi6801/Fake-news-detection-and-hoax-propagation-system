import re
import pandas as pd
import torch
from transformers import AutoTokenizer, AutoModelForSequenceClassification

from src.utils.paths import PROCESSED_DIR, OUTPUTS_DIR, BASE_DIR, ensure_dirs

# ✅ Tuned thresholds (more REAL, safer FAKE)
FAKE_TH = 0.78
REAL_TH = 0.58
MARGIN  = 0.10  # requires clear difference between probs


def clean_social_text(s: str) -> str:
    s = str(s)
    s = re.sub(r"http\S+", " ", s)      # remove URLs
    s = re.sub(r"#\w+", " ", s)         # remove hashtags
    s = re.sub(r"\s+", " ", s).strip()
    return s


def predict():
    ensure_dirs()
    OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)

    input_path = PROCESSED_DIR / "unified_posts_clean.csv"
    if not input_path.exists():
        raise FileNotFoundError("Missing unified_posts_clean.csv. Run your clean/unify step first.")

    df = pd.read_csv(input_path)

    # If clean_text exists use it, else fallback to text
    if "clean_text" not in df.columns:
        df["clean_text"] = df["text"].fillna("").astype(str)
    else:
        df["clean_text"] = df["clean_text"].fillna("").astype(str)

    df["text"] = df.get("text", "").fillna("").astype(str)
    df["url"] = df.get("url", "").fillna("").astype(str)

    # extra cleaning for social content
    df["final_text"] = df["clean_text"].apply(clean_social_text)

    # remove very short posts
    df = df[df["final_text"].str.len() >= 60].copy()

    model_dir = BASE_DIR / "models" / "distilbert_multi_fake_news"
    if not model_dir.exists():
        raise FileNotFoundError(f"Model folder not found: {model_dir}")

    tokenizer = AutoTokenizer.from_pretrained(model_dir)
    model = AutoModelForSequenceClassification.from_pretrained(model_dir)
    model.eval()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model.to(device)

    pred_labels, prob_fake, prob_real = [], [], []

    batch_size = 16
    texts = df["final_text"].tolist()

    for i in range(0, len(texts), batch_size):
        batch = texts[i:i + batch_size]

        enc = tokenizer(
            batch,
            truncation=True,
            padding=True,
            max_length=256,
            return_tensors="pt"
        )
        enc = {k: v.to(device) for k, v in enc.items()}

        with torch.no_grad():
            logits = model(**enc).logits
            probs = torch.softmax(logits, dim=1).cpu().numpy()

        # assume class0 = FAKE, class1 = REAL
        for p in probs:
            f = float(p[0])
            r = float(p[1])
            prob_fake.append(f)
            prob_real.append(r)

            # ✅ Margin-based decision (reduces wrong FAKE/REAL)
            if f >= FAKE_TH and (f - r) >= MARGIN:
                pred_labels.append("FAKE")
            elif r >= REAL_TH and (r - f) >= MARGIN:
                pred_labels.append("REAL")
            else:
                pred_labels.append("UNCERTAIN")

    df["pred_label_text"] = pred_labels
    df["pred_confidence_fake"] = prob_fake
    df["pred_confidence_real"] = prob_real

    # Save outputs
    pred_path = OUTPUTS_DIR / "predictions_multi_bert.csv"
    df.to_csv(pred_path, index=False, encoding="utf-8")

    fake_df = df[df["pred_label_text"] == "FAKE"].copy()
    fake_path = OUTPUTS_DIR / "flagged_fake_multi_bert.csv"
    fake_df.to_csv(fake_path, index=False, encoding="utf-8")

    graph_cols = [
        "post_id", "platform", "author", "created_utc", "text", "url",
        "pred_label_text", "pred_confidence_fake", "pred_confidence_real"
    ]
    graph_df = df[[c for c in graph_cols if c in df.columns]].copy()
    graph_path = OUTPUTS_DIR / "graph_ready_multi_bert.csv"
    graph_df.to_csv(graph_path, index=False, encoding="utf-8")

    print("✅ Multilingual BERT prediction completed!")
    print("Saved:", pred_path)
    print("Saved:", fake_path)
    print("Saved:", graph_path)
    print("Total posts:", len(df))
    print("FAKE:", (df["pred_label_text"] == "FAKE").sum())
    print("REAL:", (df["pred_label_text"] == "REAL").sum())
    print("UNCERTAIN:", (df["pred_label_text"] == "UNCERTAIN").sum())

    print("\n📌 Label distribution:")
    print(df["pred_label_text"].value_counts())


if __name__ == "__main__":
    predict()