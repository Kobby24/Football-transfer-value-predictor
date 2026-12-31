"""The photo script against a stand-in for Wikimedia, so no network is needed."""
import httpx
import pytest

from backend import fetch_photos as photos
from backend.database import connect
from backend.import_data import import_data


@pytest.fixture
def own_db(tmp_path):
    path = tmp_path / "app.db"
    import_data(db_path=path)
    return path


def wikimedia(with_photo: int, seen: list):
    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        params = request.url.params
        if "sparql" in request.url.path:
            query = params["query"]
            image = "http://commons.wikimedia.org/wiki/Special:FilePath/Some%20one.jpg"
            if "VALUES" not in query:
                row = {"label": {"value": "Lionel Messi"}, "image": {"value": image}}
                return httpx.Response(200, json={"results": {"bindings": [row]}})
            rows = [{"id": {"value": str(with_photo)}, "image": {"value": image}}]
            rows = rows if f'"{with_photo}"' in query else []
            return httpx.Response(200, json={"results": {"bindings": rows}})
        assert params["titles"] == "File:Some one.jpg"
        info = {
            "thumburl": "https://upload.wikimedia.org/500px-Some_one.jpg",
            "descriptionurl": "https://commons.wikimedia.org/wiki/File:Some_one.jpg",
            "extmetadata": {
                "Artist": {"value": '<a href="//x">Ann &amp; Bo</a>'},
                "LicenseShortName": {"value": "CC BY-SA 4.0"},
                "LicenseUrl": {"value": "https://creativecommons.org/licenses/by-sa/4.0"},
            },
        }
        page = {"title": "File:Some one.jpg", "imageinfo": [info]}
        return httpx.Response(200, json={"query": {"pages": [page]}})

    return httpx.Client(transport=httpx.MockTransport(answer))


def test_fetch_saves_found_and_none_and_resumes(own_db):
    top = photos.pending_players(own_db, 60, False)
    seen: list = []
    client = wikimedia(top[0], seen)
    assert photos.fetch_photos(client, own_db, limit=60, pause=0) == (60, 1)
    with connect(own_db) as db:
        row = db.execute("SELECT * FROM player_photos WHERE status = 'found'").fetchone()
        none = db.execute("SELECT COUNT(*) FROM player_photos WHERE status = 'none'").fetchone()[0]
    assert (row["player_id"], row["author"], none) == (top[0], "Ann & Bo", 59)
    assert row["image_url"].startswith("https://upload.wikimedia.org/")
    # The next run carries on with other players.
    assert not set(photos.pending_players(own_db, 60, False)) & set(top)
    assert photos.pending_players(own_db, 60, True)[0] == top[1]


def test_starts_with_most_valuable(own_db):
    ids = photos.pending_players(own_db, 5, False)
    with connect(own_db) as db:
        best = db.execute("SELECT MAX(market_value_in_eur) FROM players").fetchone()[0]
        first = db.execute(
            "SELECT market_value_in_eur FROM players WHERE player_id = ?", (ids[0],)
        ).fetchone()[0]
    assert first == best


def test_network_failure_saves_nothing(own_db, monkeypatch):
    def refuse(request):
        raise httpx.ConnectError("blocked", request=request)

    monkeypatch.setattr(photos.time, "sleep", lambda _: None)
    monkeypatch.setattr(photos.get_json, "__defaults__", (lambda _: None,))
    with pytest.raises(photos.PhotoProblem):
        photos.fetch_photos(httpx.Client(transport=httpx.MockTransport(refuse)), own_db, limit=5)
    with connect(own_db) as db:
        assert db.execute("SELECT COUNT(*) FROM player_photos").fetchone()[0] == 0


def test_waits_as_long_as_asked():
    answers = iter([httpx.Response(429, headers={"Retry-After": "7"}), httpx.Response(200, json={})])
    client = httpx.Client(transport=httpx.MockTransport(lambda _: next(answers)))
    waits: list = []
    assert photos.get_json(client, "https://example.org", {}, waits.append) == {}
    assert waits == [7.0]


def test_plain_text():
    assert photos.plain_text("<style>a{}</style><b>J. &quot;X&quot;</b>  Doe") == 'J. "X" Doe'
    assert photos.plain_text("<br>") is None
    assert photos.web_url("javascript:alert(1)") is None
