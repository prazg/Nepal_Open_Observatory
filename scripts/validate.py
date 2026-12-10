#!/usr/bin/env python3
"""Comprehensive QA & scientific integrity validator for Prakriti Nepal · Nepal Open Observatory.

Checks enforced (Python 3.12 stdlib only, zero external dependencies):
  1. Administrative boundary integrity:
     - data/geo/districts.json contains EXACTLY 77 districts.
     - data/geo/local_units.json contains EXACTLY 753 is_local_level=true municipal units
       and EXACTLY 22 is_local_level=false protected/special areas (775 total ADM3 units).
  2. Data JSON validity:
     - Every *.json file under data/ parses cleanly as UTF-8 JSON and is non-empty.
  3. Geographic bounding-box verification:
     - Every coordinate pair (lat, lon) / (latitude, longitude) and GeoJSON coordinate across
       all data/**/*.json files falls strictly inside Nepal's bounding box:
       26.25 <= lat <= 30.55 and 79.95 <= lon <= 88.32.
  4. ES Module integrity:
     - All required browser-native ES module files (js/app.js, js/core/*.js, js/modules/*.js)
       exist and declare their expected export signatures.
  5. GitHub CI/CD & Citizen-Science Automation:
     - All required .github/workflows/*.yml and .github/ISSUE_TEMPLATE/*.yml files exist
       and are non-empty.

Exit status:
  0 if all checks pass; 1 with diagnostic report if any check fails.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent

# Nepal validation bounding box (matches mapEngine.js bounds)
LAT_MIN = 26.25
LAT_MAX = 30.55
LON_MIN = 79.95
LON_MAX = 88.32

EXPECTED_DISTRICTS = 77
EXPECTED_LOCAL_LEVELS = 753
EXPECTED_PROTECTED_SPECIAL = 22
EXPECTED_ADM3_TOTAL = 775

REQUIRED_JS_EXPORTS: dict[str, list[str]] = {
    "js/app.js": ["navigate"],
    "js/core/nepalCore.js": ["adToBs", "bsToAd", "escapeHtml", "loadJson", "NEPAL_BBOX"],
    "js/core/mapEngine.js": ["createNepalMap", "loadNepalGeo", "projectPoint"],
    "js/core/charts.js": ["renderLineChart", "renderBarChart"],
    "js/modules/transect.js": ["renderOverviewHub"],
    "js/modules/agriculture.js": ["renderAgricultureHub"],
    "js/modules/monsoon.js": ["renderMonsoonHub"],
    "js/modules/biodiversity.js": ["renderBiodiversityHub"],
    "js/modules/observatory.js": ["renderObservatoryHub"],
    "js/modules/catalog.js": ["renderCatalogHub"],
}

REQUIRED_WORKFLOWS = [
    ".github/workflows/deploy-pages.yml",
    ".github/workflows/sync-open-data.yml",
    ".github/workflows/validate-pr.yml",
]

REQUIRED_ISSUE_TEMPLATES = [
    ".github/ISSUE_TEMPLATE/biodiversity-sighting.yml",
    ".github/ISSUE_TEMPLATE/phenology-observation.yml",
    ".github/ISSUE_TEMPLATE/springshed-log.yml",
    ".github/ISSUE_TEMPLATE/landslide-road-report.yml",
    ".github/ISSUE_TEMPLATE/ethnobiology-name.yml",
    ".github/ISSUE_TEMPLATE/heirloom-seed-record.yml",
]


def is_in_nepal_bbox(lat: float, lon: float) -> bool:
    """Return True if (lat, lon) lies within Nepal's bounding box."""
    if isinstance(lat, bool) or isinstance(lon, bool):
        return False
    try:
        la = float(lat)
        lo = float(lon)
    except (TypeError, ValueError):
        return False
    return LAT_MIN <= la <= LAT_MAX and LON_MIN <= lo <= LON_MAX


def _is_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool)


def find_coordinate_violations(obj: Any, path_prefix: str = "$") -> list[str]:
    """Recursively inspect JSON objects for (lat, lon) pairs or GeoJSON coords outside Nepal."""
    violations: list[str] = []

    def walk(node: Any, path: str) -> None:
        if isinstance(node, dict):
            # Explicit lat/lon keys
            for lat_k, lon_k in (("lat", "lon"), ("latitude", "longitude")):
                if lat_k in node and lon_k in node:
                    la, lo = node[lat_k], node[lon_k]
                    if _is_number(la) and _is_number(lo):
                        if not is_in_nepal_bbox(la, lo):
                            violations.append(
                                f"{path}: ({lat_k}={la}, {lon_k}={lo}) outside Nepal bbox "
                                f"[{LAT_MIN}..{LAT_MAX}, {LON_MIN}..{LON_MAX}]"
                            )
            # GeoJSON geometry coordinates ([lon, lat])
            if "type" in node and "coordinates" in node and node["type"] in (
                "Point",
                "MultiPoint",
                "LineString",
                "MultiLineString",
                "Polygon",
                "MultiPolygon",
            ):
                _walk_geojson_coords(node["coordinates"], f"{path}.coordinates")

            for k, v in node.items():
                if k == "coordinates" and "type" in node:
                    continue
                walk(v, f"{path}.{k}")
        elif isinstance(node, list):
            for idx, item in enumerate(node):
                walk(item, f"{path}[{idx}]")

    def _walk_geojson_coords(coords: Any, path: str) -> None:
        if isinstance(coords, list) and len(coords) >= 2 and _is_number(coords[0]) and _is_number(coords[1]):
            lo, la = coords[0], coords[1]
            if not is_in_nepal_bbox(la, lo):
                violations.append(
                    f"{path}: GeoJSON [lon={lo}, lat={la}] outside Nepal bbox "
                    f"[{LAT_MIN}..{LAT_MAX}, {LON_MIN}..{LON_MAX}]"
                )
        elif isinstance(coords, list):
            for idx, child in enumerate(coords):
                _walk_geojson_coords(child, f"{path}[{idx}]")

    walk(obj, path_prefix)
    return violations


def validate_boundaries(root: Path = REPO_ROOT) -> list[str]:
    errors: list[str] = []
    districts_path = root / "data" / "geo" / "districts.json"
    local_units_path = root / "data" / "geo" / "local_units.json"

    if not districts_path.exists():
        errors.append(f"Missing required boundary file: {districts_path.relative_to(root)}")
    else:
        try:
            d_data = json.loads(districts_path.read_text(encoding="utf-8"))
            features = d_data.get("features") if isinstance(d_data, dict) else None
            if not isinstance(features, list):
                errors.append("data/geo/districts.json must be a GeoJSON FeatureCollection with 'features'.")
            elif len(features) != EXPECTED_DISTRICTS:
                errors.append(
                    f"data/geo/districts.json has {len(features)} features; expected EXACTLY {EXPECTED_DISTRICTS} districts."
                )
        except Exception as exc:
            errors.append(f"Failed parsing data/geo/districts.json: {exc}")

    if not local_units_path.exists():
        errors.append(f"Missing required boundary file: {local_units_path.relative_to(root)}")
    else:
        try:
            u_data = json.loads(local_units_path.read_text(encoding="utf-8"))
            units = u_data.get("units") if isinstance(u_data, dict) else None
            if not isinstance(units, dict):
                errors.append("data/geo/local_units.json must contain a 'units' dictionary.")
            else:
                local_levels = sum(1 for v in units.values() if isinstance(v, dict) and v.get("is_local_level") is True)
                special_areas = sum(1 for v in units.values() if isinstance(v, dict) and v.get("is_local_level") is False)
                total = len(units)
                if local_levels != EXPECTED_LOCAL_LEVELS:
                    errors.append(
                        f"data/geo/local_units.json has {local_levels} is_local_level=true units; "
                        f"expected EXACTLY {EXPECTED_LOCAL_LEVELS}."
                    )
                if special_areas != EXPECTED_PROTECTED_SPECIAL:
                    errors.append(
                        f"data/geo/local_units.json has {special_areas} is_local_level=false units; "
                        f"expected EXACTLY {EXPECTED_PROTECTED_SPECIAL}."
                    )
                if total != EXPECTED_ADM3_TOTAL:
                    errors.append(
                        f"data/geo/local_units.json has {total} total ADM3 units; "
                        f"expected EXACTLY {EXPECTED_ADM3_TOTAL}."
                    )
        except Exception as exc:
            errors.append(f"Failed parsing data/geo/local_units.json: {exc}")

    return errors


def validate_data_json_files(root: Path = REPO_ROOT) -> tuple[list[str], int]:
    errors: list[str] = []
    data_dir = root / "data"
    if not data_dir.exists():
        return [f"Missing data directory: {data_dir}"], 0

    json_files = sorted(data_dir.rglob("*.json"))
    if not json_files:
        return ["No JSON files found under data/"], 0

    for path in json_files:
        rel = path.relative_to(root).as_posix()
        raw = path.read_text(encoding="utf-8").strip()
        if not raw:
            errors.append(f"{rel}: JSON file is empty.")
            continue
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as exc:
            errors.append(f"{rel}: Invalid JSON ({exc}).")
            continue

        if parsed in ({}, [], None):
            errors.append(f"{rel}: Parsed JSON payload is empty.")
            continue

        coord_issues = find_coordinate_violations(parsed)
        for issue in coord_issues[:10]:
            errors.append(f"{rel} -> {issue}")
        if len(coord_issues) > 10:
            errors.append(f"{rel} -> ... and {len(coord_issues) - 10} more coordinate violations.")

    return errors, len(json_files)


def validate_js_modules(root: Path = REPO_ROOT) -> list[str]:
    errors: list[str] = []
    for rel_path, expected_exports in REQUIRED_JS_EXPORTS.items():
        path = root / rel_path
        if not path.exists():
            errors.append(f"Missing required ES module: {rel_path}")
            continue
        content = path.read_text(encoding="utf-8")
        if not content.strip():
            errors.append(f"Empty ES module: {rel_path}")
            continue
        for sym in expected_exports:
            pattern = rf"\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+{re.escape(sym)}\b|\bexport\s*\{{[^}}]*\b{re.escape(sym)}\b"
            if not re.search(pattern, content):
                errors.append(f"{rel_path}: Missing expected ES export '{sym}'.")
    return errors


def validate_github_automation(root: Path = REPO_ROOT) -> list[str]:
    errors: list[str] = []
    for rel_path in REQUIRED_WORKFLOWS + REQUIRED_ISSUE_TEMPLATES:
        path = root / rel_path
        if not path.exists():
            errors.append(f"Missing required GitHub file: {rel_path}")
            continue
        if not path.read_text(encoding="utf-8").strip():
            errors.append(f"Empty GitHub file: {rel_path}")
    return errors


def run_all_checks(root: Path = REPO_ROOT) -> tuple[bool, dict[str, Any]]:
    boundary_errors = validate_boundaries(root)
    json_errors, json_count = validate_data_json_files(root)
    js_errors = validate_js_modules(root)
    gh_errors = validate_github_automation(root)

    all_errors = boundary_errors + json_errors + js_errors + gh_errors
    summary = {
        "passed": len(all_errors) == 0,
        "json_files_checked": json_count,
        "boundary_errors": boundary_errors,
        "json_errors": json_errors,
        "js_errors": js_errors,
        "github_errors": gh_errors,
        "total_errors": len(all_errors),
    }
    return len(all_errors) == 0, summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate Prakriti Nepal · Nepal Open Observatory repository.")
    parser.add_argument("--root", type=Path, default=REPO_ROOT, help="Repository root directory.")
    args = parser.parse_args(argv)

    passed, summary = run_all_checks(args.root)
    print("Prakriti Nepal · Observatory QA Validator")
    print("=" * 48)
    print(f"Boundary check (77 districts / 753+22 ADM3) : {'PASS' if not summary['boundary_errors'] else 'FAIL'}")
    print(f"Data JSON + Nepal bbox check ({summary['json_files_checked']} files)   : {'PASS' if not summary['json_errors'] else 'FAIL'}")
    print(f"ES Module exports check ({len(REQUIRED_JS_EXPORTS)} modules)       : {'PASS' if not summary['js_errors'] else 'FAIL'}")
    print(f"GitHub Workflows & Issue Forms ({len(REQUIRED_WORKFLOWS) + len(REQUIRED_ISSUE_TEMPLATES)} files)   : {'PASS' if not summary['github_errors'] else 'FAIL'}")

    if not passed:
        print("\nDiagnostics:", file=sys.stderr)
        for group in ("boundary_errors", "json_errors", "js_errors", "github_errors"):
            for err in summary[group]:
                print(f"  [FAIL] {err}", file=sys.stderr)
        return 1

    print("\nALL CHECKS PASSED (0 errors).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
