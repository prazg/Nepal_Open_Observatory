#!/usr/bin/env python3
"""Sync active fire hotspots (NASA FIRMS) and disaster/river watch feeds (NDRRMA BIPAD).

Sources (both keyless, Python 3.12 stdlib only):
  1. NASA FIRMS Public South Asia 24h CSV:
     https://firms.modaps.eosdis.nasa.gov/data/active_fire/suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2_South_Asia_24h.csv
     Filtered strictly to Nepal bounding box: 80.058 <= lon <= 88.201, 26.347 <= lat <= 30.447.
  2. BIPAD Portal API v1 (NDRRMA Nepal):
     - https://bipadportal.gov.np/api/v1/incident/?limit=40&ordering=-incident_on
     - https://bipadportal.gov.np/api/v1/river/?limit=60

Output:
    data/monsoon/live_hazards_snapshot.json
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = REPO_ROOT / "data" / "monsoon" / "live_hazards_snapshot.json"
USER_AGENT = "PrakritiNepal-OpenObservatory/1.0 (+https://github.com/nepal-open-observatory/prakriti-nepal)"
NPT_TZ = timezone(timedelta(hours=5, minutes=45))

# Strict Nepal geographic bounding box (matching js/core/nepalCore.js NEPAL_BBOX)
NEPAL_WEST = 80.058
NEPAL_EAST = 88.201
NEPAL_SOUTH = 26.347
NEPAL_NORTH = 30.447

FIRMS_SOUTH_ASIA_24H_CSV = (
    "https://firms.modaps.eosdis.nasa.gov/data/active_fire/"
    "suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2_South_Asia_24h.csv"
)
BIPAD_INCIDENT_URL = "https://bipadportal.gov.np/api/v1/incident/?limit=40&ordering=-incident_on"
BIPAD_RIVER_URL = "https://bipadportal.gov.np/api/v1/river/?limit=60"


def in_nepal_bbox(lat: Any, lon: Any) -> bool:
    try:
        la = float(lat)
        lo = float(lon)
    except (TypeError, ValueError):
        return False
    return NEPAL_SOUTH <= la <= NEPAL_NORTH and NEPAL_WEST <= lo <= NEPAL_EAST


def fetch_text(url: str, timeout: int = 25) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def parse_firms_nepal(csv_text: str, max_rows: int = 300) -> list[dict[str, Any]]:
    reader = csv.DictReader(io.StringIO(csv_text))
    detections: list[dict[str, Any]] = []
    for row in reader:
        lat_raw = row.get("latitude")
        lon_raw = row.get("longitude")
        if not in_nepal_bbox(lat_raw, lon_raw):
            continue
        detections.append(
            {
                "lat": round(float(lat_raw), 5),
                "lon": round(float(lon_raw), 5),
                "bright_ti4": float(row["bright_ti4"]) if row.get("bright_ti4") else None,
                "frp": float(row["frp"]) if row.get("frp") else None,
                "acq_date": row.get("acq_date"),
                "acq_time": row.get("acq_time"),
                "confidence": row.get("confidence"),
                "daynight": row.get("daynight"),
                "satellite": row.get("satellite") or "Suomi-NPP VIIRS",
            }
        )
        if len(detections) >= max_rows:
            break
    return detections


def parse_bipad_incidents(payload: dict[str, Any]) -> list[dict[str, Any]]:
    items = payload.get("results") if isinstance(payload, dict) else []
    cleaned: list[dict[str, Any]] = []
    for item in items or []:
        point = item.get("point") or {}
        coords = point.get("coordinates") if isinstance(point, dict) else None
        lat = lon = None
        if isinstance(coords, list) and len(coords) >= 2 and in_nepal_bbox(coords[1], coords[0]):
            lon = round(float(coords[0]), 5)
            lat = round(float(coords[1]), 5)
        entry: dict[str, Any] = {
            "id": item.get("id"),
            "title": item.get("title"),
            "hazard": item.get("hazard"),
            "incident_on": item.get("incidentOn") or item.get("incident_on"),
            "street_address": item.get("streetAddress") or item.get("street_address"),
            "verified": item.get("verified"),
        }
        if lat is not None and lon is not None:
            entry["lat"] = lat
            entry["lon"] = lon
        cleaned.append(entry)
    return cleaned


def parse_bipad_rivers(payload: dict[str, Any]) -> list[dict[str, Any]]:
    items = payload.get("results") if isinstance(payload, dict) else []
    cleaned: list[dict[str, Any]] = []
    for item in items or []:
        point = item.get("point") or {}
        coords = point.get("coordinates") if isinstance(point, dict) else None
        lat = lon = None
        if isinstance(coords, list) and len(coords) >= 2 and in_nepal_bbox(coords[1], coords[0]):
            lon = round(float(coords[0]), 5)
            lat = round(float(coords[1]), 5)
        entry: dict[str, Any] = {
            "id": item.get("id"),
            "title": item.get("title"),
            "basin": item.get("basin"),
            "water_level": item.get("waterLevel") or item.get("water_level"),
            "warning_level": item.get("warningLevel") or item.get("warning_level"),
            "danger_level": item.get("dangerLevel") or item.get("danger_level"),
            "status": item.get("status"),
            "steady": item.get("steady"),
        }
        if lat is not None and lon is not None:
            entry["lat"] = lat
            entry["lon"] = lon
        cleaned.append(entry)
    return cleaned


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Sync NASA FIRMS VIIRS 24h Nepal fire hotspots and NDRRMA BIPAD incidents/rivers."
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Destination JSON path.")
    parser.add_argument("--timeout", type=int, default=25, help="HTTP timeout in seconds.")
    parser.add_argument("--dry-run", action="store_true", help="Print planned URLs and bbox without fetching.")
    args = parser.parse_args(argv)

    if args.dry_run:
        print("[DRY-RUN] Planned NASA FIRMS + BIPAD Portal hazard sync:")
        print(f"  - FIRMS CSV  : {FIRMS_SOUTH_ASIA_24H_CSV}")
        print(f"    Nepal BBOX : lon {NEPAL_WEST}..{NEPAL_EAST}, lat {NEPAL_SOUTH}..{NEPAL_NORTH}")
        print(f"  - BIPAD Inc. : {BIPAD_INCIDENT_URL}")
        print(f"  - BIPAD Riv. : {BIPAD_RIVER_URL}")
        print(f"  - Output     : {args.output}")
        return 0

    now_utc = datetime.now(timezone.utc)
    now_npt = now_utc.astimezone(NPT_TZ)
    errors: list[str] = []
    successes = 0

    firms_fires: list[dict[str, Any]] = []
    bipad_incidents: list[dict[str, Any]] = []
    bipad_rivers: list[dict[str, Any]] = []

    try:
        csv_text = fetch_text(FIRMS_SOUTH_ASIA_24H_CSV, timeout=args.timeout)
        firms_fires = parse_firms_nepal(csv_text)
        successes += 1
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        errors.append(f"firms: {exc}")

    try:
        inc_data = json.loads(fetch_text(BIPAD_INCIDENT_URL, timeout=args.timeout))
        bipad_incidents = parse_bipad_incidents(inc_data)
        successes += 1
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        errors.append(f"bipad_incident: {exc}")

    try:
        riv_data = json.loads(fetch_text(BIPAD_RIVER_URL, timeout=args.timeout))
        bipad_rivers = parse_bipad_rivers(riv_data)
        successes += 1
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        errors.append(f"bipad_river: {exc}")

    if successes == 0:
        print("ERROR: All FIRMS and BIPAD hazard endpoints failed; preserving any existing snapshot.", file=sys.stderr)
        return 1

    payload = {
        "metadata": {
            "sources": [
                "NASA FIRMS SUOMI_VIIRS_C2_South_Asia_24h.csv (Public Domain)",
                "NDRRMA BIPAD Portal API v1 (/api/v1/incident/, /api/v1/river/)",
            ],
            "synced_utc": now_utc.isoformat(),
            "synced_npt": now_npt.isoformat(),
            "nepal_bbox": {
                "west": NEPAL_WEST,
                "south": NEPAL_SOUTH,
                "east": NEPAL_EAST,
                "north": NEPAL_NORTH,
            },
            "data_kind": "live_api_snapshot",
            "successful_sources": successes,
            "errors": errors,
            "caveat": (
                "FIRMS bounding-box filter is rectangular and may include cross-border edge pixels "
                "near India/Tibet; BIPAD incident counts depend on local government verification lag."
            ),
        },
        "firms_active_fires_24h": firms_fires,
        "bipad_recent_incidents": bipad_incidents,
        "bipad_river_stations": bipad_rivers,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = args.output.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp_path.replace(args.output)
    print(
        f"Synced FIRMS ({len(firms_fires)} fires) + BIPAD ({len(bipad_incidents)} incidents, "
        f"{len(bipad_rivers)} rivers) -> {args.output}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
