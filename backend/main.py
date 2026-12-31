"""The API. In production it also serves the built frontend."""
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from .config import DB_PATH, DIST_DIR, MIN_MINUTES, MODEL_PATH, PAGE_SIZE, POSITIONS, league_name
from .database import connect
from .model import ValueModel, apply_changes
from .text import normalise

log = logging.getLogger("uvicorn.error")

LIMITS = {"goals": (0, 80), "assists": (0, 60), "minutes": (MIN_MINUTES, 6000), "age": (15, 45)}

# The only sort fields accepted. A leading "-" means highest first.
SORT_SQL = {
    "name": "p.search_name",
    "club": "p.current_club_name COLLATE NOCASE",
    "league": "league_name(p.league) COLLATE NOCASE",
    "position": "p.position",
    "age": "p.age",
    "goals": "p.goals",
    "assists": "p.assists",
    "predicted_value": "p.predicted_value",
    "market_value": "p.market_value_in_eur",
}
SortField = Literal[tuple(prefix + f for f in SORT_SQL for prefix in ("", "-"))]  # type: ignore[valid-type]

SUMMARY_SELECT = """
SELECT p.*, ph.image_url AS photo_url
FROM players p
LEFT JOIN player_photos ph ON ph.player_id = p.player_id AND ph.status = 'found'
"""
SUMMARY_FIELDS = (
    "player_id", "name", "current_club_name", "position", "league", "age", "goals",
    "assists", "minutes", "market_value_in_eur", "predicted_value", "photo_url",
)
STAT_FIELDS = (
    "goals_p90", "assists_p90", "minutes_per_app", "intl_cup_minutes", "team_scored_pg",
    "team_conceded_pg", "yellows_p90", "reds_p90", "height", "low", "high",
)


class WhatIf(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    age: float | None = Field(None, ge=15, le=45)
    goals: int | None = Field(None, ge=0, le=80)
    assists: int | None = Field(None, ge=0, le=60)
    minutes: float | None = Field(None, ge=MIN_MINUTES, le=6000)


def summary(row) -> dict:
    return {
        **{field: row[field] for field in SUMMARY_FIELDS},
        "league_name": league_name(row["league"]),
        "enough_minutes": bool(row["enough_minutes"]),
    }


def create_app(
    db_path: Path = DB_PATH, model_path: Path = MODEL_PATH, dist_dir: Path = DIST_DIR
) -> FastAPI:
    state: dict = {}

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        if not Path(db_path).exists():
            raise RuntimeError(f"{db_path} not found. Run: python -m backend.import_data")
        model = ValueModel(Path(model_path))
        with connect(db_path) as db:
            state["meta"] = dict(db.execute("SELECT key, value FROM app_meta").fetchall())
            rows = db.execute("SELECT * FROM players WHERE enough_minutes = 1").fetchall()
        if state["meta"].get("as_of") != model.as_of:
            raise RuntimeError(
                "The model file and the database are from different dates. "
                "Run: python -m backend.import_data"
            )
        model.fit_averages([dict(r) for r in rows])
        state["model"] = model
        yield

    app = FastAPI(title="Player value API", lifespan=lifespan)

    @app.exception_handler(Exception)
    async def server_error(_: Request, error: Exception):
        log.error("Unhandled error", exc_info=error)
        return JSONResponse({"detail": "Something went wrong on the server."}, 500)

    def get_row(db, player_id: int):
        # SQLite integers are 64-bit; anything larger cannot be a player.
        row = None
        if 0 <= player_id < 2**63:
            row = db.execute(SUMMARY_SELECT + "WHERE p.player_id = ?", (player_id,)).fetchone()
        if row is None:
            raise HTTPException(404, "No player with that ID.")
        return row

    @app.get("/api/health")
    def health():
        with connect(db_path) as db:
            count = db.execute("SELECT COUNT(*) FROM players").fetchone()[0]
        return {"status": "ok", "as_of": state["meta"]["as_of"], "player_count": count}

    @app.get("/api/filters")
    def filters():
        with connect(db_path) as db:
            positions = {r[0] for r in db.execute("SELECT DISTINCT position FROM players")}
            leagues = [
                r[0]
                for r in db.execute("SELECT DISTINCT league FROM players WHERE league IS NOT NULL")
            ]
        leagues.sort(key=lambda code: (code == "Other", league_name(code).casefold()))
        return {
            "positions": [p for p in POSITIONS if p in positions]
            + sorted(positions - set(POSITIONS)),
            "leagues": [{"code": c, "name": league_name(c)} for c in leagues],
        }

    @app.get("/api/players/search")
    def search(
        q: str = Query("", max_length=100), limit: int = Query(8, ge=1, le=50)
    ):
        text = normalise(q)
        if len(text) < 2:
            return {"players": []}

        def escape(value: str) -> str:
            return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")

        words = text.split(" ")
        where = " AND ".join(["p.search_name LIKE ? ESCAPE '\\'"] * len(words))
        sql = f"""{SUMMARY_SELECT} WHERE {where}
            ORDER BY CASE WHEN p.search_name = ? THEN 0
                          WHEN p.search_name LIKE ? ESCAPE '\\' THEN 1 ELSE 2 END,
                     p.market_value_in_eur DESC NULLS LAST, p.search_name, p.player_id
            LIMIT ?"""
        params = [*(f"%{escape(w)}%" for w in words), text, f"{escape(text)}%", limit]
        with connect(db_path) as db:
            return {"players": [summary(r) for r in db.execute(sql, params)]}

    @app.get("/api/players")
    def list_players(
        position: str | None = None,
        league: str | None = None,
        min_age: int | None = Query(None, ge=0, le=100),
        max_age: int | None = Query(None, ge=0, le=100),
        sort: SortField = "-predicted_value",
        page: int = Query(1, ge=1, le=100_000),
        include_low_minutes: bool = False,
    ):
        conditions, params = [], []
        for value, sql in (
            (position, "p.position = ?"),
            (league, "p.league = ?"),
            (min_age, "p.age >= ?"),
            # Someone aged 21.9 is 21, so "up to 21" includes them.
            (None if max_age is None else max_age + 1, "p.age < ?"),
        ):
            if value is not None and value != "":
                conditions.append(sql)
                params.append(value)
        if not include_low_minutes:
            conditions.append("p.enough_minutes = 1")
        where = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        direction = "DESC" if sort.startswith("-") else "ASC"
        order = f"{SORT_SQL[sort.lstrip('-')]} {direction} NULLS LAST, p.player_id"
        with connect(db_path) as db:
            total = db.execute(f"SELECT COUNT(*) FROM players p {where}", params).fetchone()[0]
            rows = db.execute(
                f"{SUMMARY_SELECT} {where} ORDER BY {order} LIMIT ? OFFSET ?",
                [*params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
            ).fetchall()
        return {
            "players": [summary(r) for r in rows],
            "total": total,
            "page": page,
            "pages": max(1, -(-total // PAGE_SIZE)),
        }

    @app.get("/api/players/{player_id}")
    def player(player_id: int):
        with connect(db_path) as db:
            row = get_row(db, player_id)
            photo = db.execute(
                "SELECT image_url, author, license, license_url, source_url "
                "FROM player_photos WHERE player_id = ? AND status = 'found'",
                (player_id,),
            ).fetchone()
        model: ValueModel = state["model"]
        enough = bool(row["enough_minutes"])
        uses = model.controls(row["position"])
        return {
            **summary(row),
            **{field: row[field] for field in STAT_FIELDS},
            "photo": dict(photo) if photo else None,
            "explanation": model.explain(dict(row)),
            "position_average": model.baselines.get(row["position"]),
            "what_if": {
                "enabled": enough,
                "controls": {
                    name: {"min": low, "max": high, "used": uses[name]}
                    for name, (low, high) in LIMITS.items()
                },
            },
        }

    @app.get("/api/players/{player_id}/similar")
    def similar(player_id: int):
        with connect(db_path) as db:
            row = get_row(db, player_id)
            rows = db.execute(
                SUMMARY_SELECT + "WHERE p.position = ? AND p.player_id != ? "
                "AND p.enough_minutes = 1 "
                "ORDER BY ABS(p.predicted_value - ?), p.player_id LIMIT 5",
                (row["position"], player_id, row["predicted_value"]),
            ).fetchall()
        return {"players": [summary(r) for r in rows]}

    @app.post("/api/players/{player_id}/what-if")
    def what_if(player_id: int, body: WhatIf):
        with connect(db_path) as db:
            row = dict(get_row(db, player_id))
        if not row["enough_minutes"]:
            raise HTTPException(
                409, f"What if? needs a player with at least {MIN_MINUTES} minutes played."
            )
        changed = apply_changes(row, body.model_dump(exclude_none=True))
        result = state["model"].predict(changed)
        original = row["predicted_value"]
        return {
            **result,
            "original_value": original,
            "change_eur": result["predicted_value"] - original,
            "change_percent": (result["predicted_value"] / original - 1) * 100,
            "stats": {
                k: changed[k]
                for k in ("age", "goals", "assists", "minutes", "goals_p90", "assists_p90",
                          "intl_cup_minutes")
            },
        }

    @app.get("/api/photo-credits")
    def photo_credits():
        """Every photo in use, for the credits on the About page."""
        with connect(db_path) as db:
            rows = db.execute(
                "SELECT p.player_id, p.name, ph.author, ph.license, ph.license_url, "
                "ph.source_url FROM player_photos ph JOIN players p USING (player_id) "
                "WHERE ph.status = 'found' ORDER BY p.search_name"
            ).fetchall()
        return {"photos": [dict(r) for r in rows]}

    @app.api_route("/api/{path:path}", methods=["GET", "POST"], include_in_schema=False)
    def unknown_api(path: str):
        raise HTTPException(404, "No such endpoint.")

    # Built frontend: real files as they are, every other address gets the app itself.
    dist = Path(dist_dir).resolve()

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        index = dist / "index.html"
        if not index.exists():
            raise HTTPException(404, "The frontend has not been built yet. See the README.")
        target = (dist / path).resolve()
        if path and target.is_relative_to(dist) and target.is_file():
            hashed = path.startswith("assets/")
            cache = "public, max-age=31536000, immutable" if hashed else "no-cache"
            return FileResponse(target, headers={"Cache-Control": cache})
        if path.startswith("assets/"):
            raise HTTPException(404, "File not found.")
        return FileResponse(index, headers={"Cache-Control": "no-cache"})

    return app


app = create_app()
