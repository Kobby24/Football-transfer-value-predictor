"""Find freely licensed player photos on Wikimedia Commons.

    python -m backend.fetch_photos              the 200 most valuable players not yet checked
    python -m backend.fetch_photos --limit 1000
    python -m backend.fetch_photos --retry-none  also look again at players with no photo

Players are matched by Transfermarkt ID, never by name. Each batch is saved as it finishes, so
the script can be stopped and started again. Set PHOTO_CONTACT to an email or web address to
include it in the User-Agent, as Wikimedia asks of anyone making many requests.
"""
import argparse
import html
import os
import re
import sys
import time
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlsplit

import httpx

from .config import DB_PATH
from .database import connect

SPARQL_URL = "https://query.wikidata.org/sparql"
COMMONS_URL = "https://commons.wikimedia.org/w/api.php"
TRANSFERMARKT_ID = "P2446"
IMAGE = "P18"
KNOWN_PLAYER = ("28003", "Messi")  # used to check both property numbers
BATCH_SIZE = 50  # the most titles Commons accepts at once
# Commons serves thumbnails in fixed widths. 500 is the step that still covers 400px.
THUMB_WIDTH = 500
PAUSE_SECONDS = 1.0
MAX_WAIT = 120


class PhotoProblem(RuntimeError):
    pass


def user_agent() -> str:
    contact = os.environ.get("PHOTO_CONTACT", "").strip()
    extra = f"; {contact}" if contact else ""
    return f"PitchworthPhotoFetcher/1.0 (non-commercial football statistics app{extra}) httpx"


def get_json(client: httpx.Client, url: str, params: dict, sleep: Callable = time.sleep) -> dict:
    """GET with polite retries. Waits as long as the server asks."""
    problem = ""
    for attempt in range(5):
        delay = 2.0 ** (attempt + 1)
        try:
            response = client.get(url, params=params)
        except httpx.TransportError as error:
            problem = str(error) or type(error).__name__
        else:
            if response.status_code == 200:
                body = response.json()
                if body.get("error", {}).get("code") != "maxlag":
                    return body
                problem = "server busy"
            elif response.status_code == 429 or response.status_code >= 500:
                problem = f"HTTP {response.status_code}"
            else:
                raise PhotoProblem(f"{url} answered HTTP {response.status_code}")
            wait = response.headers.get("Retry-After", "")
            if wait.isdigit():
                delay = max(delay, float(wait))
        if attempt < 4:
            sleep(min(delay, MAX_WAIT))
    raise PhotoProblem(f"Could not reach {urlsplit(url).netloc}: {problem}")


def check_properties(client: httpx.Client) -> None:
    """Make sure the two Wikidata properties still mean what we think they mean."""
    player_id, expected = KNOWN_PLAYER
    query = f"""SELECT ?label ?image WHERE {{
        ?person wdt:{TRANSFERMARKT_ID} "{player_id}"; wdt:{IMAGE} ?image; rdfs:label ?label.
        FILTER(LANG(?label) IN ("en", "mul")) }}"""
    rows = get_json(client, SPARQL_URL, {"query": query, "format": "json"})["results"]["bindings"]
    if not any(expected in row["label"]["value"] for row in rows):
        raise PhotoProblem(
            f"Wikidata's {TRANSFERMARKT_ID} and {IMAGE} did not lead to a photo of {expected}. "
            "No photos were looked up."
        )


def find_files(client: httpx.Client, player_ids: list[int]) -> dict[int, str]:
    """Transfermarkt ID -> Commons file name."""
    values = " ".join(f'"{int(i)}"' for i in player_ids)
    query = f"""SELECT ?id ?image WHERE {{
        VALUES ?id {{ {values} }}
        ?person wdt:{TRANSFERMARKT_ID} ?id; wdt:{IMAGE} ?image. }} ORDER BY ?id ?image"""
    rows = get_json(client, SPARQL_URL, {"query": query, "format": "json"})["results"]["bindings"]
    files: dict[int, str] = {}
    for row in rows:
        name = unquote(row["image"]["value"].rsplit("/", 1)[-1]).replace("_", " ")
        files.setdefault(int(row["id"]["value"]), name)
    return files


def plain_text(value: str | None) -> str | None:
    """Drop HTML from Commons author fields."""
    if not value:
        return None
    without_blocks = re.sub(r"(?is)<(style|script).*?</\1>", " ", value)
    text = html.unescape(re.sub(r"<[^>]*>", " ", without_blocks))
    text = re.sub(r"\s+", " ", text).strip()
    return text[:200] or None


def web_url(value: str | None) -> str | None:
    if value and value.startswith("//"):
        value = "https:" + value
    return value if value and urlsplit(value).scheme in ("http", "https") else None


def describe_files(client: httpx.Client, names: list[str]) -> dict[str, dict]:
    """Commons file name -> thumbnail, author, licence and source page."""
    if not names:
        return {}
    body = get_json(client, COMMONS_URL, {
        "action": "query", "format": "json", "formatversion": "2", "maxlag": "5",
        "prop": "imageinfo", "titles": "|".join(f"File:{n}" for n in names),
        "iiprop": "url|extmetadata", "iiurlwidth": str(THUMB_WIDTH),
        "iiextmetadatafilter": "Artist|LicenseShortName|LicenseUrl",
    })
    if "query" not in body:
        raise PhotoProblem("Wikimedia Commons sent an answer without results.")
    asked = {m["to"]: m["from"] for m in body["query"].get("normalized", [])}
    found = {}
    for page in body["query"].get("pages", []):
        info = (page.get("imageinfo") or [None])[0]
        if not info:
            continue
        meta = {k: v.get("value") for k, v in info.get("extmetadata", {}).items()}
        image = web_url(info.get("thumburl"))
        licence = plain_text(meta.get("LicenseShortName"))
        # Without a licence there is nothing to credit, so don't use the picture.
        if not image or not licence:
            continue
        title = asked.get(page["title"], page["title"])
        found[title.removeprefix("File:")] = {
            "image_url": image,
            "author": plain_text(meta.get("Artist")),
            "license": licence,
            "license_url": web_url(meta.get("LicenseUrl")),
            "source_url": web_url(info.get("descriptionurl")),
        }
    return found


def pending_players(db_path: Path, limit: int, retry_none: bool) -> list[int]:
    skip = "ph.status = 'found'" if retry_none else "ph.player_id IS NOT NULL"
    with connect(db_path) as db:
        rows = db.execute(
            f"""SELECT p.player_id FROM players p LEFT JOIN player_photos ph USING (player_id)
                WHERE NOT COALESCE({skip}, 0)
                ORDER BY p.market_value_in_eur DESC NULLS LAST, p.player_id LIMIT ?""",
            (limit,),
        ).fetchall()
    return [r[0] for r in rows]


def save(db_path: Path, player_ids: list[int], photos: dict[int, dict]) -> None:
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    blank = dict.fromkeys(("image_url", "author", "license", "license_url", "source_url"))
    rows = [
        {**blank, **photos.get(i, {}), "player_id": i, "checked_at": now,
         "status": "found" if i in photos else "none"}
        for i in player_ids
    ]
    with connect(db_path) as db:
        db.executemany(
            """INSERT OR REPLACE INTO player_photos
               (player_id, status, image_url, author, license, license_url, source_url, checked_at)
               VALUES (:player_id, :status, :image_url, :author, :license, :license_url,
                       :source_url, :checked_at)""",
            rows,
        )


def fetch_photos(client: httpx.Client, db_path: Path = DB_PATH, limit: int = 200,
                 retry_none: bool = False, pause: float = PAUSE_SECONDS) -> tuple[int, int]:
    """Returns (players checked, photos found)."""
    ids = pending_players(db_path, limit, retry_none)
    if not ids:
        return 0, 0
    check_properties(client)
    found = 0
    for start in range(0, len(ids), BATCH_SIZE):
        batch = ids[start : start + BATCH_SIZE]
        time.sleep(pause)
        files = find_files(client, batch)
        details = describe_files(client, sorted(set(files.values())))
        photos = {i: details[name] for i, name in files.items() if name in details}
        save(db_path, batch, photos)
        found += len(photos)
        print(f"{start + len(batch)}/{len(ids)} checked, {found} photos found", flush=True)
    return len(ids), found


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m backend.fetch_photos")
    parser.add_argument("--limit", type=int, default=200, help="players to check (default 200)")
    parser.add_argument("--retry-none", action="store_true",
                        help="check players again if no photo was found before")
    args = parser.parse_args()
    if not DB_PATH.exists():
        print("Run python -m backend.import_data first.", file=sys.stderr)
        return 1
    try:
        with httpx.Client(headers={"User-Agent": user_agent()}, timeout=60,
                          follow_redirects=True) as client:
            checked, found = fetch_photos(client, limit=args.limit, retry_none=args.retry_none)
    except PhotoProblem as problem:
        print(f"Stopped. {problem}\nAnything already found is saved. The app works without "
              "photos, and you can run this again later.", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("\nStopped. Run it again to carry on.")
        return 130
    print(f"Done: {checked} players checked, {found} photos found.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
