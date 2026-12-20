"""Shared by the scripts that work on a trip's plan pulled to this laptop (scripts/plan.sh pull <slug>):
where its files are, and the map geometry helpers."""

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))


def trip_files(slug: str) -> tuple[Path, Path]:
    """docs/trips/<slug>/trip.json and its English, i18n/en.json."""
    base = ROOT / "docs" / "trips" / slug
    if not (base / "trip.json").is_file():
        sys.exit(f"No {base / 'trip.json'}: run scripts/plan.sh pull {slug} first.")
    return base / "trip.json", base / "i18n" / "en.json"


def slug_arg(usage: str) -> str:
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    if not args:
        sys.exit(usage)
    return args[0]


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def save(path: Path, obj) -> None:
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False), encoding="utf-8")


def dist_km(a, b) -> float:
    k = math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.32 * k)


def encode(points) -> str:
    """Google encoded polyline, precision 5."""
    out, plat, plon = [], 0, 0
    for lat, lon in points:
        ilat, ilon = round(lat * 1e5), round(lon * 1e5)
        for v in (ilat - plat, ilon - plon):
            v = ~(v << 1) if v < 0 else v << 1
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        plat, plon = ilat, ilon
    return "".join(out)


def decode(s: str, precision: int = 5) -> list[tuple[float, float]]:
    pts, i, lat, lon, f = [], 0, 0, 0, 10 ** precision
    while i < len(s):
        for which in (0, 1):
            shift = result = 0
            while True:
                b = ord(s[i]) - 63
                i += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            d = ~(result >> 1) if result & 1 else result >> 1
            if which == 0:
                lat += d
            else:
                lon += d
        pts.append((lat / f, lon / f))
    return pts
