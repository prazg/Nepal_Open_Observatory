#!/usr/bin/env python3
"""Sync active fires (NASA FIRMS) and incidents, river and rain gauges (NDRRMA BIPAD).

Sources (all keyless, Python 3.12 stdlib only):
  1. NASA FIRMS 24 h South Asia CSVs for VIIRS on NOAA-20 and NOAA-21. The Suomi-NPP
     file is also read, but by December 2026 it held a header and no rows.
     Detections are kept only if they fall inside Nepal's outline polygon.
  2. BIPAD Portal API v1:
       /incident/        recent disaster incidents
       /river-stations/  current level at each DHM gauge
       /rain-stations/   current 1-24 h totals at each DHM gauge
     Do not use /river/ or /rain/. They are archives whose first page is from 2020.

Output:
    data/monsoon/live_hazards_snapshot.json

If a source fails, its last good section is kept and metadata.sections says how old it is.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from nepal_common import (  # noqa: E402
    NEPAL_EAST,
    NEPAL_NORTH,
    NEPAL_SOUTH,
    NEPAL_WEST,
    NPT_TZ,
    REPO_ROOT,
    USER_AGENT,
    district_of,
    in_nepal,
    merge_sections,
    read_json,
    write_json_atomic,
)

DEFAULT_OUTPUT = REPO_ROOT / "data" / "monsoon" / "live_hazards_snapshot.json"

FIRMS_BASE = "https://firms.modaps.eosdis.nasa.gov/data/active_fire"
FIRMS_FEEDS = {
    "NOAA-20": f"{FIRMS_BASE}/noaa-20-viirs-c2/csv/J1_VIIRS_C2_South_Asia_24h.csv",
    "NOAA-21": f"{FIRMS_BASE}/noaa-21-viirs-c2/csv/J2_VIIRS_C2_South_Asia_24h.csv",
    "Suomi-NPP": f"{FIRMS_BASE}/suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2_South_Asia_24h.csv",
}
FIRMS_MAX_DETECTIONS = 1500  # strongest first; totals always count every detection

BIPAD_BASE = "https://bipadportal.gov.np/api/v1"
BIPAD_INCIDENT_URL = f"{BIPAD_BASE}/incident/?limit=60&ordering=-incident_on"
BIPAD_HAZARD_URL = f"{BIPAD_BASE}/hazard/?limit=200&fields=id,title_en,title_ne"
BIPAD_RIVER_URL = (
    f"{BIPAD_BASE}/river-stations/?limit=2000&fields=id,title,basin,point,water_level,"
    "warning_level,danger_level,water_level_on,steady"
)
BIPAD_RAIN_URL = f"{BIPAD_BASE}/rain-stations/?limit=2000&fields=id,title,basin,point,measured_on,averages"

# A reading older than this is not shown as current.
MAX_READING_AGE = timedelta(hours=24)

# Totals above these are treated as instrument faults, not rain. Nepal's 24 h record is
# 624 mm (Dodhara, Kanchanpur, 8 July 2024) and the feed has carried values in the millions.
# js/core/hazardLogic.js applies the same limits to readings fetched in the browser.
MAX_PLAUSIBLE_RAIN_MM = {1: 200, 3: 400, 6: 600, 12: 800, 24: 1000}

SECTION_NAMES = (
    "firms_active_fires_24h",
    "bipad_recent_incidents",
    "bipad_river_stations",
    "bipad_rain_stations",
)
FETCH_ERRORS = (urllib.error.URLError, TimeoutError, ConnectionError, OSError, ValueError, KeyError)


def fetch_text(url: str, timeout: int = 40) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def _number(raw: Any) -> float | None:
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def _point(item: dict[str, Any]) -> tuple[float, float] | None:
    """(lat, lon) from a BIPAD GeoJSON point, if it is anywhere near Nepal."""
    coords = (item.get("point") or {}).get("coordinates")
    if not isinstance(coords, list) or len(coords) < 2:
        return None
    lon, lat = _number(coords[0]), _number(coords[1])
    if lat is None or lon is None:
        return None
    if not (NEPAL_SOUTH <= lat <= NEPAL_NORTH and NEPAL_WEST <= lon <= NEPAL_EAST):
        return None
    return round(lat, 5), round(lon, 5)


def is_recent(timestamp: str | None, now: datetime, max_age: timedelta = MAX_READING_AGE) -> bool:
    if not timestamp:
        return False
    try:
        measured = datetime.fromisoformat(timestamp)
    except ValueError:
        return False
    if measured.tzinfo is None:
        measured = measured.replace(tzinfo=NPT_TZ)
    # A small allowance for clocks that run fast.
    return -timedelta(hours=1) <= now - measured <= max_age


# ---------------------------------------------------------------------------
# NASA FIRMS
# ---------------------------------------------------------------------------


def parse_firms_nepal(csv_text: str, satellite: str | None = None) -> list[dict[str, Any]]:
    """Detections inside Nepal's outline, with the district each one falls in."""
    reader = csv.DictReader(io.StringIO(csv_text))
    if not reader.fieldnames or "latitude" not in reader.fieldnames:
        raise ValueError("not a FIRMS CSV")
    detections: list[dict[str, Any]] = []
    for row in reader:
        if not in_nepal(row.get("latitude"), row.get("longitude")):
            continue
        lat, lon = float(row["latitude"]), float(row["longitude"])
        place = district_of(lat, lon)
        detections.append(
            {
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "district": place[0] if place else None,
                "province": place[1] if place else None,
                "bright_ti4": _number(row.get("bright_ti4")),
                "frp": _number(row.get("frp")),
                "acq_date": row.get("acq_date"),
                "acq_time": row.get("acq_time"),
                "confidence": row.get("confidence"),
                "daynight": row.get("daynight"),
                "satellite": satellite or row.get("satellite"),
            }
        )
    return detections


def build_fire_section(detections: list[dict[str, Any]], feeds: dict[str, int]) -> dict[str, Any]:
    strongest_first = sorted(detections, key=lambda d: -(d["frp"] or 0))
    by_district = Counter(d["district"] or "Unassigned" for d in detections)
    return {
        "total": len(detections),
        "by_satellite": dict(Counter(d["satellite"] for d in detections)),
        "by_district": dict(by_district.most_common()),
        "feed_rows_south_asia": feeds,
        "truncated": len(detections) > FIRMS_MAX_DETECTIONS,
        "detections": strongest_first[:FIRMS_MAX_DETECTIONS],
    }


def fetch_fires(timeout: int) -> dict[str, Any]:
    detections: list[dict[str, Any]] = []
    feeds: dict[str, int] = {}
    problems: list[str] = []
    for satellite, url in FIRMS_FEEDS.items():
        try:
            text = fetch_text(url, timeout)
            detections += parse_firms_nepal(text, satellite)
            feeds[satellite] = max(0, len(text.strip().splitlines()) - 1)
        except FETCH_ERRORS as exc:
            problems.append(f"{satellite}: {exc}")
    # South Asia always has detections. No rows at all means a dead feed, not a day without fires.
    if sum(feeds.values()) == 0:
        raise ValueError("no rows in any FIRMS feed; " + "; ".join(problems))
    return build_fire_section(detections, feeds)


# ---------------------------------------------------------------------------
# BIPAD
# ---------------------------------------------------------------------------


def _results(payload: Any) -> list[dict[str, Any]]:
    if not isinstance(payload, dict) or not isinstance(payload.get("results"), list):
        raise ValueError("unexpected BIPAD response")
    return payload["results"]


def parse_bipad_incidents(
    payload: dict[str, Any], hazards: dict[int, dict[str, Any]] | None = None
) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    for item in _results(payload):
        hazard = (hazards or {}).get(item.get("hazard")) or {}
        entry: dict[str, Any] = {
            "id": item.get("id"),
            "title": item.get("title"),
            "title_ne": item.get("titleNe"),
            "hazard": item.get("hazard"),
            "hazard_en": hazard.get("titleEn"),
            "hazard_ne": hazard.get("titleNe"),
            "incident_on": item.get("incidentOn") or item.get("incident_on"),
            "verified": item.get("verified"),
        }
        point = _point(item)
        if point:
            entry["lat"], entry["lon"] = point
        cleaned.append(entry)
    return cleaned


def parse_bipad_rivers(payload: dict[str, Any], now: datetime) -> dict[str, Any]:
    """Gauges with a level measured in the last 24 h. The rest are only counted."""
    items = _results(payload)
    stations: list[dict[str, Any]] = []
    for item in items:
        level, point = _number(item.get("waterLevel")), _point(item)
        if level is None or point is None or not is_recent(item.get("waterLevelOn"), now):
            continue
        stations.append(
            {
                "id": item.get("id"),
                "title": item.get("title"),
                "basin": (item.get("basin") or "").strip() or None,
                "lat": point[0],
                "lon": point[1],
                "water_level": round(level, 3),
                "warning_level": _number(item.get("warningLevel")),
                "danger_level": _number(item.get("dangerLevel")),
                "measured_on": item.get("waterLevelOn"),
                "trend": item.get("steady") or None,
            }
        )
    stations.sort(key=lambda s: s["title"] or "")
    return {"listed": len(items), "reporting": len(stations), "stations": stations}


def clean_rain_totals(averages: list[dict[str, Any]] | None) -> tuple[dict[str, float], bool]:
    """Return ({hours: mm}, suspect). A gauge with any impossible value is marked suspect."""
    totals: dict[str, float] = {}
    for entry in averages or []:
        hours, value = entry.get("interval"), _number(entry.get("value"))
        if value is None or hours not in MAX_PLAUSIBLE_RAIN_MM:
            continue
        if not 0 <= value <= MAX_PLAUSIBLE_RAIN_MM[hours]:
            return {}, True
        totals[str(hours)] = round(value, 1)
    return totals, False


def parse_bipad_rain(payload: dict[str, Any], now: datetime) -> dict[str, Any]:
    items = _results(payload)
    stations: list[dict[str, Any]] = []
    suspect: list[str] = []
    for item in items:
        point = _point(item)
        if point is None or not is_recent(item.get("measuredOn"), now):
            continue
        totals, is_suspect = clean_rain_totals(item.get("averages"))
        if is_suspect:
            suspect.append(item.get("title") or str(item.get("id")))
            continue
        if not totals:
            continue
        stations.append(
            {
                "id": item.get("id"),
                "title": item.get("title"),
                "basin": (item.get("basin") or "").strip() or None,
                "lat": point[0],
                "lon": point[1],
                "rain_mm": totals,
                "measured_on": item.get("measuredOn"),
            }
        )
    stations.sort(key=lambda s: s["title"] or "")
    return {
        "listed": len(items),
        "reporting": len(stations),
        "rejected_implausible": sorted(suspect),
        "stations": stations,
    }


def fetch_incidents(timeout: int) -> list[dict[str, Any]]:
    try:
        hazards = {h["id"]: h for h in _results(json.loads(fetch_text(BIPAD_HAZARD_URL, timeout)))}
    except FETCH_ERRORS:
        hazards = {}  # names are a convenience; the incident titles already say what happened
    return parse_bipad_incidents(json.loads(fetch_text(BIPAD_INCIDENT_URL, timeout)), hazards)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Sync NASA FIRMS fires and NDRRMA BIPAD incidents, river gauges and rain gauges."
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Destination JSON path.")
    parser.add_argument("--timeout", type=int, default=40, help="HTTP timeout in seconds.")
    parser.add_argument("--dry-run", action="store_true", help="Print planned URLs without fetching.")
    args = parser.parse_args(argv)

    if args.dry_run:
        print("[DRY-RUN] Planned NASA FIRMS + BIPAD Portal hazard sync:")
        for satellite, url in FIRMS_FEEDS.items():
            print(f"  - FIRMS {satellite:<9}: {url}")
        print("    Kept only inside : data/geo/nepal_outline.json")
        print(f"  - BIPAD incidents : {BIPAD_INCIDENT_URL}")
        print(f"  - BIPAD rivers    : {BIPAD_RIVER_URL}")
        print(f"  - BIPAD rain      : {BIPAD_RAIN_URL}")
        print(f"  - Output          : {args.output}")
        return 0

    now_utc = datetime.now(timezone.utc)
    fetchers = {
        "firms_active_fires_24h": lambda: fetch_fires(args.timeout),
        "bipad_recent_incidents": lambda: fetch_incidents(args.timeout),
        "bipad_river_stations": lambda: parse_bipad_rivers(
            json.loads(fetch_text(BIPAD_RIVER_URL, args.timeout)), now_utc
        ),
        "bipad_rain_stations": lambda: parse_bipad_rain(
            json.loads(fetch_text(BIPAD_RAIN_URL, args.timeout)), now_utc
        ),
    }
    fresh: dict[str, Any] = {}
    errors: dict[str, str] = {}
    for name in SECTION_NAMES:
        for attempt in (1, 2):
            try:
                fresh[name] = fetchers[name]()
                errors.pop(name, None)
                break
            except FETCH_ERRORS as exc:
                errors[name] = f"{type(exc).__name__}: {exc}"

    if not fresh:
        print(f"ERROR: Every hazard source failed; snapshot left untouched. {errors}", file=sys.stderr)
        return 1

    sections, status = merge_sections(read_json(args.output), fresh, errors, SECTION_NAMES, now_utc)
    payload = {
        "metadata": {
            "sources": [
                "NASA FIRMS VIIRS 375 m active fire, NOAA-20 and NOAA-21, 24 h South Asia (public domain)",
                "NDRRMA BIPAD Portal API v1: /incident/, /river-stations/, /rain-stations/ (gauges: DHM)",
            ],
            "synced_utc": now_utc.isoformat(),
            "synced_npt": now_utc.astimezone(NPT_TZ).isoformat(),
            "data_kind": "live_api_snapshot",
            "sections": status,
            "max_reading_age_hours": int(MAX_READING_AGE.total_seconds() // 3600),
            "max_plausible_rain_mm": MAX_PLAUSIBLE_RAIN_MM,
            "caveat": (
                "Not an official warning. Only gauges measured in the 24 h before the sync are listed. "
                "FIRMS marks heat, so brick kilns and crop burning appear with forest fires. BIPAD "
                "incidents depend on when local government reports them."
            ),
        },
        **sections,
    }
    write_json_atomic(args.output, payload)
    for name in SECTION_NAMES:
        state = "ok" if status[name]["ok"] else f"KEPT PREVIOUS ({status[name]['error']})"
        print(f"  {name}: {state}")
    print(f"Synced {len(fresh)}/{len(SECTION_NAMES)} hazard sections -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
