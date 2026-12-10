#!/usr/bin/env python3
"""Sync live Nepal biodiversity occurrence snapshots from GBIF v1 and iNaturalist v1.

Queries:
  - GBIF API v1 (country=NP, hasCoordinate=true):
      * Aves (taxonKey=212)
      * 6 Papilionoidea true butterfly families (excludes moths):
        9417 (Papilionidae), 7017 (Nymphalidae), 5481 (Pieridae),
        5473 (Lycaenidae), 6953 (Hesperiidae), 1933999 (Riodinidae)
  - iNaturalist API v1 (place_id=6681, quality_grade=research):
      * Birds (taxon_id=3)
      * Butterflies (taxon_id=47224)

Runs using Python 3.12 standard library only (zero external pip installs required).

Output:
    data/biodiversity/live_occurrences_snapshot.json
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = REPO_ROOT / "data" / "biodiversity" / "live_occurrences_snapshot.json"
USER_AGENT = "PrakritiNepal-OpenObservatory/1.0 (+https://github.com/nepal-open-observatory/prakriti-nepal)"
NPT_TZ = timezone(timedelta(hours=5, minutes=45))

NEPAL_LAT_MIN, NEPAL_LAT_MAX = 26.25, 30.55
NEPAL_LON_MIN, NEPAL_LON_MAX = 79.95, 88.32

GBIF_AVES_KEY = 212
GBIF_PAPILIONOIDEA_FAMILY_KEYS = [9417, 7017, 5481, 5473, 6953, 1933999]
INAT_NEPAL_PLACE_ID = 6681
INAT_TAXA = {"birds": 3, "butterflies": 47224}


def inside_nepal(lat: Any, lon: Any) -> bool:
    try:
        la = float(lat)
        lo = float(lon)
    except (TypeError, ValueError):
        return False
    return NEPAL_LAT_MIN <= la <= NEPAL_LAT_MAX and NEPAL_LON_MIN <= lo <= NEPAL_LON_MAX


def fetch_json(url: str, timeout: int = 25) -> dict[str, Any]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def build_gbif_url(taxon_keys: list[int], limit: int) -> str:
    pairs: list[tuple[str, str]] = [
        ("country", "NP"),
        ("hasCoordinate", "true"),
        ("hasGeospatialIssue", "false"),
        ("limit", str(limit)),
    ]
    for key in taxon_keys:
        pairs.append(("taxonKey", str(key)))
    return f"https://api.gbif.org/v1/occurrence/search?{urllib.parse.urlencode(pairs)}"


def build_inat_url(taxon_id: int, per_page: int) -> str:
    params = urllib.parse.urlencode(
        {
            "place_id": INAT_NEPAL_PLACE_ID,
            "taxon_id": taxon_id,
            "quality_grade": "research",
            "per_page": per_page,
            "order": "desc",
            "order_by": "observed_on",
        }
    )
    return f"https://api.inaturalist.org/v1/observations?{params}"


def normalize_gbif_records(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    for row in results:
        lat = row.get("decimalLatitude")
        lon = row.get("decimalLongitude")
        if not inside_nepal(lat, lon):
            continue
        cleaned.append(
            {
                "gbif_key": row.get("key"),
                "species": row.get("species") or row.get("scientificName"),
                "family": row.get("family"),
                "event_date": row.get("eventDate"),
                "lat": round(float(lat), 5),
                "lon": round(float(lon), 5),
                "elevation_m": row.get("elevation"),
                "locality": row.get("locality") or row.get("stateProvince"),
                "basis_of_record": row.get("basisOfRecord"),
                "license": row.get("license"),
            }
        )
    return cleaned


def normalize_inat_records(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    for obs in results:
        geojson = obs.get("geojson") or {}
        coords = geojson.get("coordinates") or []
        if len(coords) != 2:
            continue
        lon, lat = coords[0], coords[1]
        if not inside_nepal(lat, lon):
            continue
        taxon = obs.get("taxon") or {}
        cleaned.append(
            {
                "inat_id": obs.get("id"),
                "species": taxon.get("name"),
                "common_name": taxon.get("preferred_common_name"),
                "observed_on": obs.get("observed_on"),
                "lat": round(float(lat), 5),
                "lon": round(float(lon), 5),
                "place_guess": obs.get("place_guess"),
                "geoprivacy": obs.get("geoprivacy") or obs.get("taxon_geoprivacy"),
                "license_code": obs.get("license_code"),
                "uri": obs.get("uri"),
            }
        )
    return cleaned


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Sync Nepal bird and butterfly occurrence snapshots from GBIF v1 and iNaturalist v1."
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Destination JSON path.")
    parser.add_argument("--limit", type=int, default=40, help="Max records per endpoint.")
    parser.add_argument("--timeout", type=int, default=25, help="HTTP timeout in seconds.")
    parser.add_argument("--dry-run", action="store_true", help="Print planned API URLs without fetching.")
    args = parser.parse_args(argv)

    gbif_aves_url = build_gbif_url([GBIF_AVES_KEY], args.limit)
    gbif_butterflies_url = build_gbif_url(GBIF_PAPILIONOIDEA_FAMILY_KEYS, args.limit)
    inat_birds_url = build_inat_url(INAT_TAXA["birds"], min(args.limit, 30))
    inat_butterflies_url = build_inat_url(INAT_TAXA["butterflies"], min(args.limit, 30))

    if args.dry_run:
        print("[DRY-RUN] Planned GBIF & iNaturalist Nepal queries:")
        print(f"  - GBIF Aves        : {gbif_aves_url}")
        print(f"  - GBIF Butterflies : {gbif_butterflies_url}")
        print(f"  - iNat Birds       : {inat_birds_url}")
        print(f"  - iNat Butterflies : {inat_butterflies_url}")
        print(f"  - Output           : {args.output}")
        return 0

    now_utc = datetime.now(timezone.utc)
    now_npt = now_utc.astimezone(NPT_TZ)
    errors: list[str] = []
    sections: dict[str, Any] = {
        "gbif_aves": {"total_count": None, "records": []},
        "gbif_butterflies": {"total_count": None, "records": []},
        "inat_birds": {"total_results": None, "records": []},
        "inat_butterflies": {"total_results": None, "records": []},
    }

    queries = [
        ("gbif_aves", gbif_aves_url, "gbif"),
        ("gbif_butterflies", gbif_butterflies_url, "gbif"),
        ("inat_birds", inat_birds_url, "inat"),
        ("inat_butterflies", inat_butterflies_url, "inat"),
    ]

    successes = 0
    for key, url, kind in queries:
        try:
            data = fetch_json(url, timeout=args.timeout)
            if kind == "gbif":
                sections[key] = {
                    "total_count": data.get("count"),
                    "records": normalize_gbif_records(data.get("results") or []),
                }
            else:
                sections[key] = {
                    "total_results": data.get("total_results"),
                    "records": normalize_inat_records(data.get("results") or []),
                }
            successes += 1
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            errors.append(f"{key}: {exc}")

    if successes == 0:
        print("ERROR: All GBIF/iNaturalist fetches failed; preserving any existing snapshot.", file=sys.stderr)
        return 1

    payload = {
        "metadata": {
            "sources": [
                "GBIF Occurrence API v1 (country=NP; Aves=212; 6 Papilionoidea families)",
                "iNaturalist API v1 (place_id=6681; Birds=3; Butterflies=47224)",
            ],
            "license_note": "Per-record Creative Commons licenses apply; inspect each record's license field.",
            "synced_utc": now_utc.isoformat(),
            "synced_npt": now_npt.isoformat(),
            "data_kind": "live_api_snapshot",
            "successful_endpoints": successes,
            "errors": errors,
            "caveat": (
                "GBIF butterfly queries filter explicitly to the 6 Papilionoidea family keys "
                "(9417, 7017, 5481, 5473, 6953, 1933999) to exclude moths. Threatened species "
                "coordinates on iNaturalist may be obscured."
            ),
        },
        **sections,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = args.output.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp_path.replace(args.output)
    print(f"Synced GBIF + iNaturalist Nepal snapshot ({successes}/4 endpoints) -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
