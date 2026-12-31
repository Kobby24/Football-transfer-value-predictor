import math

import numpy as np
import pytest

from backend.config import CSV_PATH
from backend.import_data import ImportProblem, check_predictions, read_csv
from backend.model import FEATURE_GROUPS, GROUP_OF, apply_changes


def test_predictions_match_csv(model):
    assert check_predictions(model, read_csv(CSV_PATH)) < 0.001


def test_mismatched_predictions_are_refused(model):
    frame = read_csv(CSV_PATH)
    frame.loc[0, "predicted_value"] *= 1.01
    with pytest.raises(ImportProblem):
        check_predictions(model, frame)


def test_contributions_multiply_back_to_prediction(model, rows):
    """For every player: average x product of effects = prediction, on the log scale."""
    for position in model.pipelines:
        players = [r for r in rows if r["position"] == position]
        enough = [r for r in players if r["enough_minutes"]]
        average_log = model.predict_log(position, enough).mean()
        assert math.log(model.baselines[position]) == pytest.approx(average_log)
        logs = model.predict_log(position, players)
        for row, log_value in list(zip(players, logs))[::20]:
            groups = model.explain(row)
            assert sum(g["log_effect"] for g in groups) == pytest.approx(
                log_value - average_log, abs=1e-9
            )
            product = np.prod([1 + g["percent"] / 100 for g in groups])
            assert product == pytest.approx(math.exp(log_value - average_log), rel=1e-6)


def test_explanation_lists_only_groups_the_position_uses(model, rows):
    for position in model.pipelines:
        row = next(r for r in rows if r["position"] == position)
        groups = model.explain(row)
        assert {g["group"] for g in groups} == {GROUP_OF[f] for f in model.features(position)}
        sizes = [abs(g["log_effect"]) for g in groups]
        assert sizes == sorted(sizes, reverse=True)


def test_every_feature_has_a_plain_group(model):
    assert set(model.columns) == {f for names in FEATURE_GROUPS.values() for f in names}


def test_apply_changes_recomputes_derived_features():
    row = {"age": 30.0, "age_sq": 16.0, "goals": 10.0, "assists": 5.0, "goals_p90": 0.5,
           "assists_p90": 0.25, "minutes": 1800.0, "intl_cup_minutes": 700.0, "height": 180.0}
    new = apply_changes(row, {"goals": 20, "minutes": 600.0, "age": 24.0})
    assert new["goals_p90"] == pytest.approx(3.0)
    assert new["assists_p90"] == pytest.approx(0.75)
    assert new["age_sq"] == pytest.approx(4.0)
    assert new["intl_cup_minutes"] == 600.0
    assert new["height"] == 180.0
    assert row["goals"] == 10.0
