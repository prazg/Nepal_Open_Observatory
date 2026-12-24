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
     - Every "report" button in js/ opens a form that exists, and fills in fields it has.
  6. Snapshot contents (what a file says, not only that it parses):
     - fires are inside Nepal's border; gauge readings carry a time and were recent when
       saved; rain totals are possible; most wildlife records are inside Nepal;
     - every price series in the market history lines up with its dates.
  7. Offline file list: sw.js names every script, stylesheet and data file.

With --max-age-days N it checks only how old each source's data is, and exits 1 if any
is older. The daily workflow runs this last, so that a dead source is noticed.

Exit status:
  0 if all checks pass; 1 with diagnostic report if any check fails.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build_sw  # noqa: E402
from nepal_common import in_nepal, read_json  # noqa: E402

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


def form_fields(template_text: str) -> set[str]:
    return set(re.findall(r"^\s+id:\s*([\w-]+)\s*$", template_text, re.M))


def validate_issue_links(root: Path = REPO_ROOT) -> list[str]:
    """Each generateGitHubIssueUrl('x.yml', title, {field: ...}) must match a real form."""
    errors: list[str] = []
    templates = {
        p.name: form_fields(p.read_text(encoding="utf-8")) for p in (root / ".github/ISSUE_TEMPLATE").glob("*.yml")
    }
    for path in sorted((root / "js").rglob("*.js")):
        source = path.read_text(encoding="utf-8")
        rel = path.relative_to(root).as_posix()
        for name in re.findall(r"template:\s*'([^']+\.yml)'", source):
            if name not in templates:
                errors.append(f"{rel}: links to issue form '{name}', which does not exist.")
        for match in re.finditer(r"generateGitHubIssueUrl\(\s*'([^']+)'", source):
            name = match.group(1)
            if name not in templates:
                errors.append(f"{rel}: links to issue form '{name}', which does not exist.")
                continue
            call = source[match.start() : source.index(");", match.start())]
            for field in re.findall(r"^\s{2,}(\w+):", call, re.M):
                if field not in templates[name]:
                    errors.append(f"{rel}: fills in '{field}', which {name} does not have.")
    return errors


def _parse_time(text: str | None) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(text or "")
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone(timedelta(hours=5, minutes=45)))


def validate_snapshots(root: Path = REPO_ROOT) -> list[str]:
    errors: list[str] = []

    hazards = read_json(root / "data/monsoon/live_hazards_snapshot.json")
    sections = (hazards.get("metadata") or {}).get("sections") or {}
    fires = hazards.get("firms_active_fires_24h") or {}
    outside = [d for d in fires.get("detections", []) if not in_nepal(d.get("lat"), d.get("lon"))]
    if outside:
        errors.append(f"live_hazards_snapshot: {len(outside)} fire detections are outside Nepal.")
    for name, time_key in (("bipad_river_stations", "measured_on"), ("bipad_rain_stations", "measured_on")):
        saved = _parse_time((sections.get(name) or {}).get("fetched_utc"))
        for station in (hazards.get(name) or {}).get("stations", []):
            measured = _parse_time(station.get(time_key))
            if measured is None:
                errors.append(f"live_hazards_snapshot: {name} '{station.get('title')}' has no reading time.")
            elif saved and saved - measured > timedelta(hours=25):
                errors.append(f"live_hazards_snapshot: {name} '{station.get('title')}' was already old when saved.")
    for station in (hazards.get("bipad_rain_stations") or {}).get("stations", []):
        if any(not 0 <= mm <= 1000 for mm in station.get("rain_mm", {}).values()):
            errors.append(f"live_hazards_snapshot: impossible rain total at '{station.get('title')}'.")

    wildlife = read_json(root / "data/biodiversity/live_occurrences_snapshot.json")
    for name in ("gbif_aves", "gbif_butterflies", "inat_birds", "inat_butterflies"):
        records = (wildlife.get(name) or {}).get("records", [])
        abroad = sum(1 for r in records if not in_nepal(r.get("lat"), r.get("lon")))
        if abroad:
            errors.append(f"live_occurrences_snapshot: {abroad} of {len(records)} {name} records are outside Nepal.")

    history = read_json(root / "data/agriculture/kalimati_history.json")
    dates = history.get("dates") or []
    if not dates:
        errors.append("kalimati_history: no dates.")
    if dates != sorted(set(dates)):
        errors.append("kalimati_history: dates are repeated or out of order.")
    for name, entry in (history.get("commodities") or {}).items():
        if len(entry.get("avg", [])) != len(dates):
            errors.append(f"kalimati_history: '{name}' has {len(entry.get('avg', []))} prices for {len(dates)} dates.")
        elif any(v is not None and v <= 0 for v in entry["avg"]):
            errors.append(f"kalimati_history: '{name}' has a price of zero or less.")
    return errors


def validate_offline_list(root: Path = REPO_ROOT) -> list[str]:
    source = (root / "sw.js").read_text(encoding="utf-8")
    if build_sw.render(source, root) != source:
        return ["sw.js: the offline file lists are out of date. Run: python scripts/build_sw.py"]
    return []


def source_ages(root: Path = REPO_ROOT, now: datetime | None = None) -> dict[str, float | None]:
    """Days since each source was last fetched successfully (None = never)."""
    now = now or datetime.now(timezone.utc)
    stamps: dict[str, str | None] = {}
    for rel in ("data/monsoon/live_hazards_snapshot.json", "data/biodiversity/live_occurrences_snapshot.json"):
        for name, status in ((read_json(root / rel).get("metadata") or {}).get("sections") or {}).items():
            stamps[name] = status.get("fetched_utc")
    stations = read_json(root / "data/monsoon/live_weather_snapshot.json").get("stations") or []
    for label, key in (("weather_forecast", "forecast_fetched_utc"), ("air_quality", "air_quality_fetched_utc")):
        times = [s.get(key) for s in stations]
        stamps[label] = min(times) if times and all(times) else None
    dates = read_json(root / "data/agriculture/kalimati_history.json").get("dates") or []
    stamps["kalimati_prices"] = f"{dates[-1]}T00:00:00+05:45" if dates else None
    ages: dict[str, float | None] = {}
    for name, stamp in stamps.items():
        parsed = _parse_time(stamp)
        ages[name] = (now - parsed).total_seconds() / 86400 if parsed else None
    return ages


def report_ages(root: Path, max_days: float) -> int:
    # The market closes for festivals such as Dashain, so allow it longer.
    limits = {"kalimati_prices": max(max_days, 10)}
    late = 0
    for name, age in sorted(source_ages(root).items()):
        limit = limits.get(name, max_days)
        is_late = age is None or age > limit
        late += is_late
        text = "never fetched" if age is None else f"{age:.1f} days old"
        print(f"{'::error::' if is_late else '  '}{name}: {text} (limit {limit:g})")
    return 1 if late else 0


def run_all_checks(root: Path = REPO_ROOT) -> tuple[bool, dict[str, Any]]:
    boundary_errors = validate_boundaries(root)
    json_errors, json_count = validate_data_json_files(root)
    js_errors = validate_js_modules(root)
    gh_errors = validate_github_automation(root) + validate_issue_links(root)
    snapshot_errors = validate_snapshots(root)
    offline_errors = validate_offline_list(root)

    all_errors = boundary_errors + json_errors + js_errors + gh_errors + snapshot_errors + offline_errors
    summary = {
        "passed": len(all_errors) == 0,
        "json_files_checked": json_count,
        "boundary_errors": boundary_errors,
        "json_errors": json_errors,
        "js_errors": js_errors,
        "github_errors": gh_errors,
        "snapshot_errors": snapshot_errors,
        "offline_errors": offline_errors,
        "total_errors": len(all_errors),
    }
    return len(all_errors) == 0, summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate Prakriti Nepal · Nepal Open Observatory repository.")
    parser.add_argument("--root", type=Path, default=REPO_ROOT, help="Repository root directory.")
    parser.add_argument("--max-age-days", type=float, help="Only check that no source is older than this.")
    args = parser.parse_args(argv)

    if args.max_age_days is not None:
        return report_ages(args.root, args.max_age_days)

    passed, summary = run_all_checks(args.root)
    print("Prakriti Nepal · Observatory QA Validator")
    print("=" * 48)
    print(f"Boundary check (77 districts / 753+22 ADM3) : {'PASS' if not summary['boundary_errors'] else 'FAIL'}")
    print(f"Data JSON + Nepal bbox check ({summary['json_files_checked']} files)   : {'PASS' if not summary['json_errors'] else 'FAIL'}")
    print(f"ES Module exports check ({len(REQUIRED_JS_EXPORTS)} modules)       : {'PASS' if not summary['js_errors'] else 'FAIL'}")
    print(f"GitHub Workflows & Issue Forms ({len(REQUIRED_WORKFLOWS) + len(REQUIRED_ISSUE_TEMPLATES)} files)   : {'PASS' if not summary['github_errors'] else 'FAIL'}")

    print(f"Snapshot contents check                    : {'PASS' if not summary['snapshot_errors'] else 'FAIL'}")
    print(f"Offline file list check                    : {'PASS' if not summary['offline_errors'] else 'FAIL'}")

    if not passed:
        print("\nDiagnostics:", file=sys.stderr)
        for group in (
            "boundary_errors",
            "json_errors",
            "js_errors",
            "github_errors",
            "snapshot_errors",
            "offline_errors",
        ):
            for err in summary[group]:
                print(f"  [FAIL] {err}", file=sys.stderr)
        return 1

    print("\nALL CHECKS PASSED (0 errors).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
