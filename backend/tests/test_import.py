import pytest

from backend.database import connect
from backend.import_data import ImportProblem, import_data
from backend.text import normalise


@pytest.mark.parametrize(
    "name, expected",
    [
        ("Kylian Mbappé", "kylian mbappe"),
        ("Martin Ødegaard", "martin odegaard"),
        ("Pierre-Emile Højbjerg", "pierre emile hojbjerg"),
        ("Łukasz Đorđe", "lukasz dorde"),
        ("Yıldız İlkay", "yildiz ilkay"),
        ("Groß Kjær", "gross kjaer"),
        ("Konan N’Dri", "konan ndri"),
        ("Gi\u0301sli", "gisli"),
    ],
)
def test_normalise(name, expected):
    assert normalise(name) == expected


def test_reimport_is_safe_and_keeps_photos(tmp_path):
    path = tmp_path / "app.db"
    first = import_data(db_path=path)
    with connect(path) as db:
        db.execute(
            "INSERT INTO player_photos (player_id, status, checked_at) VALUES (418560, 'none', 'x')"
        )
    import_data(db_path=path)
    with connect(path) as db:
        assert db.execute("SELECT COUNT(*) FROM player_photos").fetchone()[0] == 1
        count = db.execute("SELECT COUNT(*) FROM players").fetchone()[0]
        assert str(count) == first["player_count"]
        indexed = {r[1] for r in db.execute("PRAGMA index_list(players)")}
        assert len(indexed) == 4


def test_failed_import_keeps_old_data(tmp_path, db_path):
    bad = tmp_path / "bad.csv"
    bad.write_text("player_id,name\n1,Someone\n")
    with pytest.raises(ImportProblem, match="missing these columns"):
        import_data(csv_path=bad, db_path=db_path)
    with connect(db_path) as db:
        assert db.execute("SELECT COUNT(*) FROM players").fetchone()[0] > 1000
