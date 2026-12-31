"""Build data/app.db from the two supplied files.

    python -m backend.import_data

Safe to run again after replacing the files. Saved photos are kept.
"""
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from .config import CSV_PATH, DB_PATH, MODEL_PATH
from .database import CSV_COLUMNS, INDEX_SQL, META_SQL, PHOTOS_SQL, PLAYERS_SQL, connect
from .model import ModelVersionError, ValueModel
from .text import normalise

TOLERANCE = 0.001


class ImportProblem(RuntimeError):
    pass


def read_csv(path: Path) -> pd.DataFrame:
    frame = pd.read_csv(path)
    missing = [c for c in CSV_COLUMNS if c not in frame.columns]
    if missing:
        raise ImportProblem(f"{path.name} is missing these columns: {', '.join(missing)}")
    frame = frame[list(CSV_COLUMNS)]
    if frame.empty:
        raise ImportProblem(f"{path.name} has no players in it.")
    if frame["player_id"].duplicated().any():
        raise ImportProblem(f"{path.name} lists the same player_id more than once.")
    return frame


def to_rows(frame: pd.DataFrame) -> list[dict]:
    """Plain Python rows, with blanks as None."""
    clean = frame.astype(object).where(frame.notna(), None)
    return clean.to_dict("records")


def check_predictions(model: ValueModel, frame: pd.DataFrame) -> float:
    """Recompute every value. Returns the largest relative difference from the CSV."""
    unknown = set(frame["position"]) - set(model.pipelines)
    if unknown:
        raise ImportProblem(f"The model has no pipeline for these positions: {unknown}")
    worst = 0.0
    for position, group in frame.groupby("position"):
        logs = model.predict_log(position, to_rows(group))
        low, high = model.ranges[position]
        for column, offset in (("predicted_value", 0.0), ("low", low), ("high", high)):
            error = np.abs(np.exp(logs + offset) / group[column].to_numpy() - 1)
            worst = max(worst, float(np.max(error)))
    if not worst <= TOLERANCE:  # also catches NaN
        raise ImportProblem(
            f"Predictions differ from the CSV by up to {worst:.2%}. The model and the "
            "player file probably come from different runs. Nothing was changed."
        )
    return worst


def import_data(csv_path=CSV_PATH, model_path=MODEL_PATH, db_path=DB_PATH) -> dict:
    for path in (csv_path, model_path):
        if not Path(path).exists():
            raise ImportProblem(f"Missing file: {path}")
    frame = read_csv(Path(csv_path))
    model = ValueModel(Path(model_path))
    worst = check_predictions(model, frame)

    rows = to_rows(frame)
    for row in rows:
        row["search_name"] = normalise(row["name"])
        row["enough_minutes"] = int(row["enough_minutes"])
    columns = [*CSV_COLUMNS, "search_name"]
    meta = {
        "as_of": model.as_of,
        "sklearn_version": model.sklearn_version,
        "player_count": str(len(rows)),
        "imported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }

    # One transaction, so a failed import leaves the old data in place.
    with connect(Path(db_path)) as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute(PHOTOS_SQL)
        db.execute(META_SQL)
        db.execute("DROP TABLE IF EXISTS players")
        db.execute(PLAYERS_SQL)
        placeholders = ", ".join(f":{c}" for c in columns)
        db.executemany(
            f"INSERT INTO players ({', '.join(columns)}) VALUES ({placeholders})", rows
        )
        for statement in INDEX_SQL:
            db.execute(statement)
        db.executemany("INSERT OR REPLACE INTO app_meta VALUES (?, ?)", meta.items())
    return {**meta, "largest_difference": worst}


def main() -> int:
    try:
        result = import_data()
    except (ImportProblem, ModelVersionError) as problem:
        print(f"Import failed. {problem}", file=sys.stderr)
        return 1
    print(f"Imported {result['player_count']} players, stats up to {result['as_of']}.")
    print(f"Model check passed: largest difference {result['largest_difference']:.1e}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
