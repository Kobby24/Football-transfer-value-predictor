"""Paths and fixed lists shared by the API and the scripts."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("APP_DATA_DIR", ROOT / "data"))
MODEL_PATH = DATA_DIR / "transfer_value_model.joblib"
CSV_PATH = DATA_DIR / "player_features.csv"
DB_PATH = Path(os.environ.get("APP_DB_PATH", DATA_DIR / "app.db"))
DIST_DIR = ROOT / "frontend" / "dist"

MIN_MINUTES = 450
PAGE_SIZE = 25

POSITIONS = ["Goalkeeper", "Defender", "Midfield", "Attack"]

LEAGUE_NAMES = {
    "GB1": "Premier League",
    "ES1": "LaLiga",
    "IT1": "Serie A",
    "L1": "Bundesliga",
    "FR1": "Ligue 1",
    "NL1": "Eredivisie",
    "PO1": "Liga Portugal",
    "BE1": "Belgian Pro League",
    "TR1": "Süper Lig",
    "SC1": "Scottish Premiership",
    "GR1": "Super League Greece",
    "RU1": "Russian Premier League",
    "UKR1": "Ukrainian Premier League",
    "DK1": "Danish Superliga",
    "Other": "Other league",
}


def league_name(code: str | None) -> str | None:
    """Readable league name. Unknown codes are shown as they are."""
    return LEAGUE_NAMES.get(code, code) if code else None
