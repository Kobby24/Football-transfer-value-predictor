"""Tests run against the real supplied files, imported into a temporary database."""
import pytest
from fastapi.testclient import TestClient

from backend.config import CSV_PATH
from backend.database import connect
from backend.import_data import import_data, read_csv, to_rows
from backend.main import create_app
from backend.model import ValueModel


@pytest.fixture(scope="session")
def db_path(tmp_path_factory):
    path = tmp_path_factory.mktemp("data") / "app.db"
    import_data(db_path=path)
    return path


@pytest.fixture(scope="session")
def client(db_path, tmp_path_factory):
    app = create_app(db_path=db_path, dist_dir=tmp_path_factory.mktemp("dist"))
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def rows():
    return to_rows(read_csv(CSV_PATH))


@pytest.fixture(scope="session")
def model(rows):
    value_model = ValueModel()
    value_model.fit_averages(rows)
    return value_model


@pytest.fixture
def query(db_path):
    """First player id matching a SQL condition."""

    def run(condition: str) -> int:
        with connect(db_path) as db:
            row = db.execute(
                f"SELECT player_id FROM players WHERE {condition} ORDER BY player_id LIMIT 1"
            ).fetchone()
        assert row, f"The data has no player where {condition}"
        return row[0]

    return run
