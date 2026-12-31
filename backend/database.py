"""SQLite schema and connections."""
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from .config import league_name

# Column name -> SQL type, in CSV order.
CSV_COLUMNS = {
    "player_id": "INTEGER PRIMARY KEY",
    "name": "TEXT NOT NULL",
    "current_club_name": "TEXT",
    "position": "TEXT NOT NULL",
    "league": "TEXT",
    "age": "REAL",
    "age_sq": "REAL",
    "goals": "REAL",
    "assists": "REAL",
    "goals_p90": "REAL",
    "assists_p90": "REAL",
    "minutes": "REAL",
    "minutes_per_app": "REAL",
    "intl_cup_minutes": "REAL",
    "team_scored_pg": "REAL",
    "team_conceded_pg": "REAL",
    "yellows_p90": "REAL",
    "reds_p90": "REAL",
    "height": "REAL",
    "year": "REAL",
    "market_value_in_eur": "REAL",
    "predicted_value": "REAL NOT NULL",
    "low": "REAL NOT NULL",
    "high": "REAL NOT NULL",
    "enough_minutes": "INTEGER NOT NULL",
}

PLAYERS_SQL = (
    "CREATE TABLE players ("
    + ", ".join(f"{name} {kind}" for name, kind in CSV_COLUMNS.items())
    + ", search_name TEXT NOT NULL)"
)

INDEX_SQL = [
    f"CREATE INDEX idx_players_{column} ON players ({column})"
    for column in ("search_name", "position", "league", "predicted_value")
]

PHOTOS_SQL = """
CREATE TABLE IF NOT EXISTS player_photos (
    player_id INTEGER PRIMARY KEY,
    status TEXT NOT NULL CHECK (status IN ('found', 'none')),
    image_url TEXT,
    author TEXT,
    license TEXT,
    license_url TEXT,
    source_url TEXT,
    checked_at TEXT NOT NULL
)"""

META_SQL = "CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)"


@contextmanager
def connect(path: Path):
    """Open a connection, commit on success, roll back on error, always close."""
    connection = sqlite3.connect(path, timeout=15)
    connection.row_factory = sqlite3.Row
    connection.create_function("league_name", 1, league_name, deterministic=True)
    try:
        with connection:
            yield connection
    finally:
        connection.close()
