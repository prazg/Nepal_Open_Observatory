#!/usr/bin/env python3
"""Shared helpers for the Prakriti Nepal sync scripts (Python 3.12 stdlib only).

Kept in one place so every pipeline agrees on:
  - what "inside Nepal" means (the national outline polygon, not a rectangle that
    also covers parts of India and Tibet);
  - the Bikram Sambat month table (tests assert it equals js/core/nepalCore.js);
  - how a snapshot behaves when an upstream source fails (keep the last good data
    and say how old it is, rather than overwrite it with an empty list).
"""

from __future__ import annotations

import functools
import json
import math
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable

REPO_ROOT = Path(__file__).resolve().parent.parent
USER_AGENT = "PrakritiNepal-OpenObservatory/1.1 (+https://github.com/prazg/Nepal_Open_Observatory)"
NPT_TZ = timezone(timedelta(hours=5, minutes=45))

# Coarse pre-filter only. Use in_nepal() for the real test.
NEPAL_WEST, NEPAL_EAST = 80.058, 88.201
NEPAL_SOUTH, NEPAL_NORTH = 26.347, 30.447

# ---------------------------------------------------------------------------
# Bikram Sambat calendar
# ---------------------------------------------------------------------------

BS_ANCHOR_AD = date(2018, 4, 14)  # 1 Baisakh 2075 BS
BS_FIRST_YEAR = 2075
BS_MONTH_DAYS: dict[int, list[int]] = {
    2075: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    2076: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
    2077: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
    2078: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
    2079: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
    2081: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
    2082: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
    2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
}

DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

# Spellings seen on Nepali government pages for each month.
_BS_MONTH_NAMES_NE: list[tuple[str, ...]] = [
    ("वैशाख", "बैशाख", "बैसाख"),
    ("जेठ", "जेष्ठ", "ज्येष्ठ"),
    ("असार", "आषाढ"),
    ("साउन", "श्रावण"),
    ("भदौ", "भाद्र"),
    ("असोज", "आश्विन", "आश्विन"),
    ("कार्तिक", "कात्तिक"),
    ("मंसिर", "मङ्सिर", "मार्ग"),
    ("पुस", "पौष"),
    ("माघ",),
    ("फागुन", "फाल्गुन", "फाल्गुण"),
    ("चैत", "चैत्र"),
]


def ad_to_bs(day: date) -> tuple[int, int, int]:
    """Convert a Gregorian date to (year, month, day) Bikram Sambat."""
    remaining = (day - BS_ANCHOR_AD).days
    if remaining < 0:
        raise ValueError(f"{day} is before the supported range (from {BS_ANCHOR_AD}).")
    for year in sorted(BS_MONTH_DAYS):
        for month_index, length in enumerate(BS_MONTH_DAYS[year]):
            if remaining < length:
                return year, month_index + 1, remaining + 1
            remaining -= length
    raise ValueError(f"{day} is after the supported range (to {max(BS_MONTH_DAYS)} BS).")


def bs_to_ad(year: int, month: int, day: int) -> date:
    """Convert a Bikram Sambat date to Gregorian. Raises ValueError if it does not exist."""
    if year not in BS_MONTH_DAYS or not 1 <= month <= 12:
        raise ValueError(f"Unsupported BS date {year}-{month}-{day}.")
    if not 1 <= day <= BS_MONTH_DAYS[year][month - 1]:
        raise ValueError(f"BS date {year}-{month}-{day} does not exist.")
    offset = sum(sum(BS_MONTH_DAYS[y]) for y in BS_MONTH_DAYS if y < year)
    offset += sum(BS_MONTH_DAYS[year][: month - 1]) + day - 1
    return BS_ANCHOR_AD + timedelta(days=offset)


def parse_bs_date_ne(text: str) -> tuple[int, int, int] | None:
    """Find a Nepali-language BS date such as 'पुस ०९, २०८३' and return (year, month, day)."""
    normalized = text.translate(DEVANAGARI_DIGITS)
    for month_index, names in enumerate(_BS_MONTH_NAMES_NE):
        for name in names:
            match = re.search(rf"{name}\s+(\d{{1,2}})\s*,?\s*(\d{{4}})", normalized)
            if match:
                return int(match.group(2)), month_index + 1, int(match.group(1))
    return None


# ---------------------------------------------------------------------------
# Geography
# ---------------------------------------------------------------------------

Ring = list[list[float]]


def _rings(geometry: dict[str, Any]) -> list[list[Ring]]:
    """Return a geometry as a list of polygons, each a list of rings."""
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"]]
    if geometry["type"] == "MultiPolygon":
        return geometry["coordinates"]
    return []


def _in_ring(lon: float, lat: float, ring: Ring) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def point_in_geometry(lat: float, lon: float, geometry: dict[str, Any]) -> bool:
    for polygon in _rings(geometry):
        if polygon and _in_ring(lon, lat, polygon[0]):
            if not any(_in_ring(lon, lat, hole) for hole in polygon[1:]):
                return True
    return False


@functools.lru_cache(maxsize=1)
def _outline_geometries() -> tuple[dict[str, Any], ...]:
    data = json.loads((REPO_ROOT / "data" / "geo" / "nepal_outline.json").read_text(encoding="utf-8"))
    return tuple(f["geometry"] for f in data["features"])


@functools.lru_cache(maxsize=1)
def _districts() -> tuple[tuple[str, str, dict[str, Any], tuple[float, float, float, float]], ...]:
    data = json.loads((REPO_ROOT / "data" / "geo" / "districts.json").read_text(encoding="utf-8"))
    out = []
    for feature in data["features"]:
        geometry = feature["geometry"]
        lons = [pt[0] for poly in _rings(geometry) for pt in poly[0]]
        lats = [pt[1] for poly in _rings(geometry) for pt in poly[0]]
        props = feature["properties"]
        out.append((props["name"], props["province"], geometry, (min(lons), min(lats), max(lons), max(lats))))
    return tuple(out)


def _as_lat_lon(lat: Any, lon: Any) -> tuple[float, float] | None:
    try:
        return float(lat), float(lon)
    except (TypeError, ValueError):
        return None


def in_nepal(lat: Any, lon: Any) -> bool:
    """True if the point is inside Nepal's national outline."""
    point = _as_lat_lon(lat, lon)
    if point is None:
        return False
    la, lo = point
    if not (NEPAL_SOUTH <= la <= NEPAL_NORTH and NEPAL_WEST <= lo <= NEPAL_EAST):
        return False
    return any(point_in_geometry(la, lo, g) for g in _outline_geometries())


KM_PER_DEGREE = 111.195
# The district shapes are simplified, so thin gaps open between neighbours and along the national
# border. They cover about 0.27% of Nepal, and no point in them was more than 0.8 km from a district
# (150,000 random points, December 2026). One VIIRS fire pixel is itself 375 m wide.
MAX_DISTRICT_GAP_KM = 1.0


def _km_to_geometry(lat: float, lon: float, geometry: dict[str, Any]) -> float:
    """Distance from a point to the nearest edge of a shape, flat-earth, for a few km at most."""
    east = math.cos(math.radians(lat))
    nearest = math.inf
    for polygon in _rings(geometry):
        for ring in polygon:
            for (x1, y1, *_), (x2, y2, *_) in zip(ring, ring[1:]):
                ax, ay = (x1 - lon) * east, y1 - lat
                dx, dy = (x2 - x1) * east, y2 - y1
                length2 = dx * dx + dy * dy
                along = min(1.0, max(0.0, -(ax * dx + ay * dy) / length2)) if length2 else 0.0
                nearest = min(nearest, math.hypot(ax + along * dx, ay + along * dy))
    return nearest * KM_PER_DEGREE


def district_of(lat: Any, lon: Any) -> tuple[str, str] | None:
    """Return (district, province) for a point in Nepal, or None outside the country.

    A point in a gap between the simplified district shapes gets the nearest district.
    """
    point = _as_lat_lon(lat, lon)
    if point is None:
        return None
    la, lo = point
    for name, province, geometry, (w, s, e, n) in _districts():
        if w <= lo <= e and s <= la <= n and point_in_geometry(la, lo, geometry):
            return name, province
    if not in_nepal(la, lo):
        return None
    reach = 1.2 * MAX_DISTRICT_GAP_KM / KM_PER_DEGREE  # a degree of longitude is shorter, hence the margin
    near = [
        (_km_to_geometry(la, lo, geometry), name, province)
        for name, province, geometry, (w, s, e, n) in _districts()
        if w - reach <= lo <= e + reach and s - reach <= la <= n + reach
    ]
    if not near or min(near)[0] > MAX_DISTRICT_GAP_KM:
        return None
    return min(near)[1:]


# ---------------------------------------------------------------------------
# Snapshots
# ---------------------------------------------------------------------------


def read_json(path: Path) -> dict[str, Any]:
    """Read a JSON object, or return {} if the file is missing or damaged."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def write_text_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


def dumps_rows(obj: Any, level: int = 0) -> str:
    """Indented JSON, but with each record in a list on one line.

    Snapshots are committed every day, so this keeps files about half the size of
    fully indented JSON and makes the daily diff one line per changed record.
    """
    pad, inner = "  " * level, "  " * (level + 1)
    if isinstance(obj, dict) and obj:
        body = ",\n".join(
            f"{inner}{json.dumps(str(k), ensure_ascii=False)}: {dumps_rows(v, level + 1)}" for k, v in obj.items()
        )
        return "{\n" + body + "\n" + pad + "}"
    if isinstance(obj, list) and obj and isinstance(obj[0], dict):
        body = ",\n".join(inner + json.dumps(item, ensure_ascii=False) for item in obj)
        return "[\n" + body + "\n" + pad + "]"
    return json.dumps(obj, ensure_ascii=False)


def write_json_atomic(path: Path, payload: Any) -> None:
    write_text_atomic(path, dumps_rows(payload) + "\n")


def merge_sections(
    previous: dict[str, Any],
    fresh: dict[str, Any],
    errors: dict[str, str],
    section_names: Iterable[str],
    now_utc: datetime,
) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """Combine newly fetched sections with the last good copy of any that failed.

    Returns (sections, status). status[name] records whether this run fetched the
    section and when the data in it was actually fetched, so the site can show the
    true age of what it displays.
    """
    previous_status = (previous.get("metadata") or {}).get("sections") or {}
    sections: dict[str, Any] = {}
    status: dict[str, dict[str, Any]] = {}
    for name in section_names:
        if name in fresh:
            sections[name] = fresh[name]
            status[name] = {"ok": True, "fetched_utc": now_utc.isoformat(), "error": None}
        else:
            sections[name] = previous.get(name)
            old = previous_status.get(name) or {}
            status[name] = {
                "ok": False,
                "fetched_utc": old.get("fetched_utc") if sections[name] is not None else None,
                "error": errors.get(name, "not fetched"),
            }
    return sections, status
