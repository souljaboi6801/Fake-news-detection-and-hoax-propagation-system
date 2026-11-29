import pandas as pd
from pathlib import Path
from sklearn.model_selection import train_test_split
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import classification_report, accuracy_score
from xgboost import XGBClassifier
import joblib

from src.utils.paths import LABELED_DIR, BASE_DIR

def load_isot():
    isot_dir = LABELED_DIR / "isot"
    true_path = isot_dir / "True.csv"
    fake_path = isot_dir / "Fake.csv"

    if not true_path.exists() or not fake_path.exists():
        raise FileNotFoundError("Place True.csv and Fake.csv inside data/labeled/isot/")

    df_true = pd.read_csv(true_path)
    df_fake = pd.read_csv(fake_path)

    df_true["label"] = 1   # real
    df_fake["label"] = 0   # fake

    df = pd.concat([df_true, df_fake], ignore_index=True)

    # Combine title + text (better)
    df["content"] = (df["title"].fillna("") + " " + df["text"].fillna("")).str.strip()

    # Remove empty
    df = df[df["content"].str.len() > 0].copy()

    return df[["content", "label"]]

def train():
    df = load_isot()

    X_train, X_test, y_train, y_test = train_test_split(
        df["content"], df["label"], test_size=0.2, random_state=42, stratify=df["label"]
    )

    # TF-IDF
    vectorizer = TfidfVectorizer(
        max_features=30000,
        ngram_range=(1, 2),
        stop_words="english"
    )

    X_train_vec = vectorizer.fit_transform(X_train)
    X_test_vec = vectorizer.transform(X_test)

    # XGBoost
    model = XGBClassifier(
        n_estimators=400,
        max_depth=6,
        learning_rate=0.1,
        subsample=0.8,
        colsample_bytree=0.8,
        eval_metric="logloss",
        n_jobs=-1
    )

    model.fit(X_train_vec, y_train)

    # Evaluate
    preds = model.predict(X_test_vec)

    print("\n✅ Accuracy:", accuracy_score(y_test, preds))
    print("\n✅ Classification Report:\n", classification_report(y_test, preds))

    # Save model + vectorizer
    models_dir = BASE_DIR / "models"
    models_dir.mkdir(exist_ok=True)

    joblib.dump(model, models_dir / "xgboost_model.pkl")
    joblib.dump(vectorizer, models_dir / "tfidf_vectorizer.pkl")

    print("\n✅ Saved:")
    print(models_dir / "xgboost_model.pkl")
    print(models_dir / "tfidf_vectorizer.pkl")

if __name__ == "__main__":
    train()
