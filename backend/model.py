"""Loads the supplied model and turns player rows into values and explanations."""
from __future__ import annotations

import math
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn

from .config import MODEL_PATH

# Plain-language groups. Features not listed here get a group of their own.
FEATURE_GROUPS = {
    "Age": ["age", "age_sq"],
    "Goals": ["goals", "goals_p90"],
    "Assists": ["assists", "assists_p90"],
    "Playing time": ["minutes", "minutes_per_app"],
    "European football": ["intl_cup_minutes"],
    "Team results": ["team_scored_pg", "team_conceded_pg"],
    "Discipline": ["yellows_p90", "reds_p90"],
    "Height": ["height"],
    "Season trend": ["year"],
    "League": ["league"],
}
GROUP_OF = {feature: group for group, names in FEATURE_GROUPS.items() for feature in names}

# Every model input that moves when a What-if control moves.
CONTROL_EFFECTS = {
    "goals": {"goals", "goals_p90"},
    "assists": {"assists", "assists_p90"},
    "minutes": {"minutes", "goals_p90", "assists_p90", "intl_cup_minutes"},
    "age": {"age", "age_sq"},
}


class ModelVersionError(RuntimeError):
    pass


def apply_changes(row: dict, changes: dict) -> dict:
    """Apply What-if changes and recompute every feature derived from them."""
    new = {**row, **changes}
    if new["minutes"]:
        for stat in ("goals", "assists"):
            if new[stat] is not None:
                new[f"{stat}_p90"] = new[stat] / new["minutes"] * 90
    if new["age"] is not None:
        new["age_sq"] = (new["age"] - 26) ** 2
    if new["intl_cup_minutes"] is not None and new["minutes"] is not None:
        new["intl_cup_minutes"] = min(new["intl_cup_minutes"], new["minutes"])
    return new


class ValueModel:
    def __init__(self, path: Path = MODEL_PATH):
        # Only ever point this at a model file you trust: joblib files can run code.
        bundle = joblib.load(path)
        self.sklearn_version: str = bundle["sklearn_version"]
        if self.sklearn_version != sklearn.__version__:
            raise ModelVersionError(
                f"The model was saved with scikit-learn {self.sklearn_version} but "
                f"{sklearn.__version__} is installed. Change the pin in "
                "backend/requirements.txt and install again."
            )
        self.pipelines = bundle["models"]
        self.ranges = bundle["ranges"]
        self.as_of = str(bundle["as_of"])
        self.columns = [*bundle["num_features"], "league"]
        # For each position, the source feature behind each transformed column.
        self._sources = {p: self._column_sources(pipe) for p, pipe in self.pipelines.items()}
        self._averages: dict[str, np.ndarray] = {}
        self.baselines: dict[str, float] = {}

    def _column_sources(self, pipeline) -> list[str]:
        prep = pipeline.named_steps["prep"]
        sources: list[str] = []
        for name, transformer, columns in prep.transformers_:
            if name == "remainder" or transformer == "drop":
                continue
            for output in transformer.get_feature_names_out(columns):
                if output in columns:
                    sources.append(output)
                else:  # one-hot output such as "league_GB1"
                    sources.append(next(c for c in columns if output.startswith(f"{c}_")))
        if len(sources) != len(pipeline.named_steps["lr"].coef_):
            raise RuntimeError("Could not match the model's coefficients to its features.")
        return sources

    def features(self, position: str) -> set[str]:
        return set(self._sources[position])

    def controls(self, position: str) -> dict[str, bool]:
        """Which What-if controls can change this position's prediction."""
        used = self.features(position)
        return {name: bool(effects & used) for name, effects in CONTROL_EFFECTS.items()}

    def _frame(self, rows: list[dict]) -> pd.DataFrame:
        frame = pd.DataFrame(rows, columns=self.columns)
        numeric = self.columns[:-1]
        frame[numeric] = frame[numeric].astype(float)
        frame["league"] = frame["league"].astype(object)
        return frame

    def predict_log(self, position: str, rows: list[dict]) -> np.ndarray:
        return self.pipelines[position].predict(self._frame(rows))

    def predict(self, row: dict) -> dict[str, float]:
        position = row["position"]
        log_value = float(self.predict_log(position, [row])[0])
        low, high = self.ranges[position]
        return {
            "predicted_value": math.exp(log_value),
            "low": math.exp(log_value + low),
            "high": math.exp(log_value + high),
        }

    def _contributions(self, position: str, rows: list[dict]) -> np.ndarray:
        pipeline = self.pipelines[position]
        transformed = pipeline.named_steps["prep"].transform(self._frame(rows))
        if hasattr(transformed, "toarray"):
            transformed = transformed.toarray()
        return np.asarray(transformed) * pipeline.named_steps["lr"].coef_

    def fit_averages(self, rows: list[dict]) -> None:
        """Average contributions per position, from players with enough minutes."""
        for position, pipeline in self.pipelines.items():
            group = [r for r in rows if r["position"] == position and r["enough_minutes"]]
            if not group:
                continue
            average = self._contributions(position, group).mean(axis=0)
            self._averages[position] = average
            self.baselines[position] = math.exp(
                float(average.sum() + pipeline.named_steps["lr"].intercept_)
            )

    def explain(self, row: dict) -> list[dict]:
        """Effect of each feature group against the position's average, biggest first."""
        position = row["position"]
        if position not in self._averages:
            return []
        delta = self._contributions(position, [row])[0] - self._averages[position]
        groups: dict[str, float] = {}
        for source, value in zip(self._sources[position], delta):
            label = GROUP_OF.get(source, source.replace("_", " ").capitalize())
            groups[label] = groups.get(label, 0.0) + float(value)
        return [
            {"group": label, "log_effect": value, "percent": (math.exp(value) - 1) * 100}
            for label, value in sorted(groups.items(), key=lambda g: -abs(g[1]))
        ]
