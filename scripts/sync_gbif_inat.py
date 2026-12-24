#!/usr/bin/env python3
"""Sync live Nepal biodiversity occurrence snapshots from GBIF v1 and iNaturalist v1.

Queries:
  - GBIF API v1 (country=NP, hasCoordinate=true):
      * Aves (taxonKey=212)
      * 6 Papilionoidea true butterfly families (excludes moths):
        9417 (Papilionidae), 7017 (Nymphalidae), 5481 (Pieridae),
        5473 (Lycaenidae), 6953 (Hesperiidae), 1933999 (Riodinidae)
  - iNaturalist API v1 (place_id=7335, quality_grade=research):
      * Birds (taxon_id=3)
      * Butterflies (taxon_id=47224)

place_id 7335 is Nepal. (6681, used until December 2026, is India.) Every record is also
checked against Nepal's outline polygon, so a wrong place id cannot pass unnoticed again.

If an endpoint fails, its last good section is kept and metadata.sections says how old it is.

Runs using Python 3.12 standard library only (zero external pip installs required).

Output:
    data/biodiversity/live_occurrences_snapshot.json
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from nepal_common import (  # noqa: E402
    NPT_TZ,
    REPO_ROOT,
    USER_AGENT,
    in_nepal,
    merge_sections,
    read_json,
    write_json_atomic,
)

DEFAULT_OUTPUT = REPO_ROOT / "data" / "biodiversity" / "live_occurrences_snapshot.json"

GBIF_AVES_KEY = 212
GBIF_PAPILIONOIDEA_FAMILY_KEYS = [9417, 7017, 5481, 5473, 6953, 1933999]
INAT_NEPAL_PLACE_ID = 7335  # https://www.inaturalist.org/places/7335 = Nepal
INAT_TAXA = {"birds": 3, "butterflies": 47224}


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
        if not in_nepal(lat, lon):
            continue
        cleaned.append(
            {
                "gbif_key": row.get("key"),
                # Null when the record is identified only to genus or higher.
                "species": row.get("species"),
                "scientific_name": row.get("scientificName"),
                "taxon_rank": row.get("taxonRank"),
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
        if not in_nepal(lat, lon):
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
    queries = {
        "gbif_aves": (gbif_aves_url, "gbif"),
        "gbif_butterflies": (gbif_butterflies_url, "gbif"),
        "inat_birds": (inat_birds_url, "inat"),
        "inat_butterflies": (inat_butterflies_url, "inat"),
    }
    fresh: dict[str, Any] = {}
    errors: dict[str, str] = {}
    for key, (url, kind) in queries.items():
        try:
            data = fetch_json(url, timeout=args.timeout)
            results = data.get("results") or []
            if kind == "gbif":
                records = normalize_gbif_records(results)
                section = {"total_count": data.get("count"), "records": records}
            else:
                records = normalize_inat_records(results)
                section = {"total_results": data.get("total_results"), "records": records}
            if results and len(records) < len(results) / 2:
                raise ValueError(
                    f"only {len(records)} of {len(results)} records are inside Nepal; is the place filter right?"
                )
            fresh[key] = section
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            errors[key] = f"{type(exc).__name__}: {exc}"
        time.sleep(1)  # iNaturalist asks for about one request a second

    if not fresh:
        print("ERROR: All GBIF/iNaturalist fetches failed; preserving any existing snapshot.", file=sys.stderr)
        return 1

    sections, status = merge_sections(read_json(args.output), fresh, errors, queries, now_utc)
    payload = {
        "metadata": {
            "sources": [
                "GBIF Occurrence API v1 (country=NP; Aves=212; 6 Papilionoidea families)",
                f"iNaturalist API v1 (place_id={INAT_NEPAL_PLACE_ID} Nepal; Birds=3; Butterflies=47224)",
            ],
            "license_note": "Per-record Creative Commons licenses apply; inspect each record's license field.",
            "synced_utc": now_utc.isoformat(),
            "synced_npt": now_npt.isoformat(),
            "data_kind": "live_api_snapshot",
            "sections": status,
            "caveat": (
                "GBIF butterfly queries filter explicitly to the 6 Papilionoidea family keys "
                "(9417, 7017, 5481, 5473, 6953, 1933999) to exclude moths. Records are clipped to Nepal's "
                "outline. iNaturalist obscures the coordinates of threatened species."
            ),
        },
        **sections,
    }
    write_json_atomic(args.output, payload)
    for key in queries:
        state = "ok" if status[key]["ok"] else f"KEPT PREVIOUS ({status[key]['error']})"
        print(f"  {key}: {state}")
    print(f"Synced GBIF + iNaturalist Nepal snapshot ({len(fresh)}/4 endpoints) -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
