"""Name normalisation, used for both stored names and typed queries."""
import re
import unicodedata

_SPECIAL = str.maketrans(
    {
        "ø": "o", "ł": "l", "đ": "d", "ð": "d", "ı": "i", "ß": "ss", "æ": "ae",
        "œ": "oe", "þ": "th",
        # Every kind of hyphen or dash becomes a space.
        "-": " ", "‐": " ", "‑": " ", "–": " ", "—": " ",
        # Apostrophes vary in the data (N'Dri, N’Dri), so ignore them.
        "'": None, "’": None, "‘": None, "`": None, "´": None,
    }
)


def normalise(text: str) -> str:
    # The special letters go first: NFKD would turn "´" into a space.
    lowered = text.lower().translate(_SPECIAL)
    decomposed = unicodedata.normalize("NFKD", lowered)
    plain = "".join(c for c in decomposed if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", plain).strip()
