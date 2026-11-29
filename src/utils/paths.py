from pathlib import Path

# Root folder = FakeNews_HoaxPropagation_System
BASE_DIR = Path(__file__).resolve().parents[2]

DATA_DIR = BASE_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
PROCESSED_DIR = DATA_DIR / "processed"
OUTPUTS_DIR = DATA_DIR / "outputs"
LABELED_DIR = DATA_DIR / "labeled"

def ensure_dirs():
    """Create folders if not exist."""
    (RAW_DIR / "reddit").mkdir(parents=True, exist_ok=True)
    (RAW_DIR / "mastodon").mkdir(parents=True, exist_ok=True)
    (RAW_DIR / "telegram").mkdir(parents=True, exist_ok=True)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
    LABELED_DIR.mkdir(parents=True, exist_ok=True)
