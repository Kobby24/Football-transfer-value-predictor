import pytest

from backend.config import PAGE_SIZE
from backend.database import connect

HAALAND = 418560


def ids(response):
    assert response.status_code == 200, response.text
    return [p["player_id"] for p in response.json()["players"]]


def search(client, q, **params):
    return client.get("/api/players/search", params={"q": q, **params})


def test_health(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok" and body["player_count"] > 1000 and body["as_of"]


# Search

@pytest.mark.parametrize("accented, plain", [
    ("Kylian Mbappé", "kylian mbappe"), ("Ødegaard", "odegaard"), ("Højbjerg", "HOJBJERG"),
])
def test_search_ignores_accents(client, accented, plain):
    found = ids(search(client, accented))
    assert found and found == ids(search(client, plain))


def test_search_words_in_any_order(client):
    assert HAALAND in ids(search(client, "haaland erl"))


def test_search_needs_two_characters(client):
    assert ids(search(client, "h")) == [] and ids(search(client, "  ")) == []


def test_search_ranking(client):
    players = search(client, "pedri", limit=50).json()["players"]
    ranks = []
    for p in players:
        name = p["name"].lower()
        ranks.append((0 if name == "pedri" else 1 if name.startswith("pedri") else 2,
                      -(p["market_value_in_eur"] or 0)))
    assert ranks[0][0] == 0 and ranks == sorted(ranks)


def test_search_limit_and_wildcards(client):
    assert len(ids(search(client, "an"))) == 8
    assert len(ids(search(client, "an", limit=3))) == 3
    assert ids(search(client, "%%")) == [] and ids(search(client, "__")) == []
    assert ids(search(client, "' OR 1=1 --")) == []


def test_low_minutes_player_in_search_but_not_lists(client, query):
    player_id = query("enough_minutes = 0 AND position = 'Attack' AND predicted_value > 1e9")
    name = client.get(f"/api/players/{player_id}").json()["name"]
    assert player_id in ids(search(client, name))
    assert player_id not in ids(client.get("/api/players"))
    shown = ids(client.get("/api/players", params={"include_low_minutes": True}))
    assert player_id in shown


# Explore

def test_filters_endpoint(client):
    body = client.get("/api/filters").json()
    assert body["positions"] == ["Goalkeeper", "Defender", "Midfield", "Attack"]
    assert {"code": "GB1", "name": "Premier League"} in body["leagues"]
    assert body["leagues"][-1] == {"code": "Other", "name": "Other league"}


def test_list_filters(client):
    params = {"position": "Defender", "league": "ES1", "min_age": 20, "max_age": 21}
    body = client.get("/api/players", params=params).json()
    assert body["total"] > 0
    for p in body["players"]:
        assert (p["position"], p["league"], p["enough_minutes"]) == ("Defender", "ES1", True)
        assert 20 <= p["age"] < 22


def test_paging_covers_everyone_once(client):
    params = {"league": "DK1", "position": "Midfield", "sort": "goals"}
    first = client.get("/api/players", params=params).json()
    seen = []
    for page in range(1, first["pages"] + 1):
        seen += ids(client.get("/api/players", params={**params, "page": page}))
    assert len(seen) == len(set(seen)) == first["total"] > PAGE_SIZE


@pytest.mark.parametrize("field", ["predicted_value", "market_value_in_eur", "age", "goals"])
def test_sorting(client, field):
    key = "market_value" if field == "market_value_in_eur" else field
    for prefix, reverse in (("", False), ("-", True)):
        players = client.get("/api/players", params={"sort": prefix + key}).json()["players"]
        values = [p[field] for p in players]
        assert values == sorted(values, reverse=reverse)


def test_missing_values_sort_last(client):
    for sort in ("market_value", "-market_value"):
        last = client.get("/api/players", params={"sort": sort}).json()["pages"]
        page = client.get("/api/players", params={"sort": sort, "page": last}).json()
        assert page["players"][-1]["market_value_in_eur"] is None


@pytest.mark.parametrize("params", [
    {"sort": "name; DROP TABLE players"}, {"sort": "search_name"}, {"page": 0}, {"min_age": "x"},
])
def test_bad_list_input(client, params):
    assert client.get("/api/players", params=params).status_code == 422


# Player

def test_player(client):
    body = client.get(f"/api/players/{HAALAND}").json()
    assert body["name"] == "Erling Haaland" and body["league_name"] == "Premier League"
    assert body["low"] < body["predicted_value"] < body["high"]
    assert body["photo"] is None and body["photo_url"] is None
    assert body["what_if"]["enabled"] is True


@pytest.mark.parametrize("path", ["", "/similar"])
@pytest.mark.parametrize("player_id", [1, -5, 10**30])
def test_unknown_player(client, path, player_id):
    assert client.get(f"/api/players/{player_id}{path}").status_code == 404


def test_unknown_player_what_if(client):
    assert client.post("/api/players/1/what-if", json={}).status_code == 404


@pytest.mark.parametrize("column", ["height", "current_club_name", "market_value_in_eur"])
def test_missing_values(client, query, column):
    player_id = query(f"{column} IS NULL AND enough_minutes = 1 AND position = 'Attack'")
    body = client.get(f"/api/players/{player_id}").json()
    assert body[column] is None
    assert body["predicted_value"] > 0 and body["explanation"]
    result = client.post(f"/api/players/{player_id}/what-if", json={})
    assert result.json()["predicted_value"] == pytest.approx(body["predicted_value"])


def test_low_minutes_player(client, query):
    player_id = query("enough_minutes = 0")
    body = client.get(f"/api/players/{player_id}").json()
    assert body["enough_minutes"] is False and body["what_if"]["enabled"] is False
    assert client.post(f"/api/players/{player_id}/what-if", json={"goals": 3}).status_code == 409


def test_similar(client):
    me = client.get(f"/api/players/{HAALAND}").json()
    players = client.get(f"/api/players/{HAALAND}/similar").json()["players"]
    assert len(players) == 5
    assert all(p["position"] == me["position"] and p["enough_minutes"] for p in players)
    assert HAALAND not in [p["player_id"] for p in players]


# What if?

def what_if(client, body, player_id=HAALAND):
    return client.post(f"/api/players/{player_id}/what-if", json=body)


def test_what_if_without_changes_for_every_position(client, query):
    for position in ("Attack", "Midfield", "Defender", "Goalkeeper"):
        player_id = query(f"position = '{position}' AND enough_minutes = 1")
        stored = client.get(f"/api/players/{player_id}").json()
        same = {k: stored[k] for k in ("age", "goals", "assists", "minutes")}
        for body in ({}, same):
            result = what_if(client, body, player_id).json()
            for key in ("predicted_value", "low", "high"):
                assert result[key] == pytest.approx(stored[key], rel=1e-9)
            assert result["change_percent"] == pytest.approx(0, abs=1e-6)


def test_what_if_goals_updates_goals_per_90(client):
    stored = client.get(f"/api/players/{HAALAND}").json()
    result = what_if(client, {"goals": 10}).json()
    assert result["stats"]["goals_p90"] == pytest.approx(10 / stored["minutes"] * 90)
    assert result["stats"]["goals_p90"] != stored["goals_p90"]
    assert result["predicted_value"] < stored["predicted_value"]


def test_what_if_caps_european_minutes(client, query):
    player_id = query("intl_cup_minutes > 800")
    assert what_if(client, {"minutes": 450}, player_id).json()["stats"]["intl_cup_minutes"] == 450


@pytest.mark.parametrize("body", [
    {"age": 14.9}, {"age": 46}, {"goals": -1}, {"goals": 81}, {"assists": 61}, {"minutes": 449},
    {"minutes": 6001}, {"goals": "lots"}, {"height": 200}, {"goals": 2.5},
])
def test_what_if_rejects_bad_input(client, body):
    assert what_if(client, body).status_code == 422


def test_goalkeeper_controls(client, query):
    player_id = query("position = 'Goalkeeper' AND enough_minutes = 1")
    controls = client.get(f"/api/players/{player_id}").json()["what_if"]["controls"]
    assert not controls["goals"]["used"] and not controls["assists"]["used"]
    assert controls["age"]["used"] and controls["minutes"]["used"]


# Photos

def test_photo_and_credit_are_returned(client, db_path):
    url = "https://upload.wikimedia.org/x.jpg"
    with connect(db_path) as db:
        db.execute("INSERT INTO player_photos VALUES (?, 'found', ?, 'A', 'CC BY 4.0', 'l', 's', 'x')",
                   (HAALAND, url))
    try:
        body = client.get(f"/api/players/{HAALAND}").json()
        assert body["photo_url"] == url and body["photo"]["author"] == "A"
        assert client.get("/api/photo-credits").json()["photos"][0]["name"] == "Erling Haaland"
    finally:
        with connect(db_path) as db:
            db.execute("DELETE FROM player_photos")


def test_unknown_api_path_is_json_404(client):
    response = client.get("/api/nope")
    assert response.status_code == 404 and "detail" in response.json()
