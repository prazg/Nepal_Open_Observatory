#!/usr/bin/env python3
"""Sync 7-day weather forecasts and CAMS air quality for 8 Nepal climate stations.

Uses keyless Open-Meteo Forecast and Air Quality APIs (CC BY 4.0) with Python 3.12
standard library only (zero external pip installs required).

Output:
    data/monsoon/live_weather_snapshot.json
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
DEFAULT_OUTPUT = REPO_ROOT / "data" / "monsoon" / "live_weather_snapshot.json"
USER_AGENT = "PrakritiNepal-OpenObservatory/1.0 (+https://github.com/nepal-open-observatory/prakriti-nepal)"
NPT_TZ = timezone(timedelta(hours=5, minutes=45))

NEPAL_STATIONS: list[dict[str, Any]] = [
    {"id": "kathmandu", "name": "Kathmandu", "province": "Bagmati", "zone": "Mid-Hills", "elevation_m": 1350, "lat": 27.7172, "lon": 85.3240},
    {"id": "pokhara", "name": "Pokhara", "province": "Gandaki", "zone": "Mid-Hills (High-Rainfall)", "elevation_m": 827, "lat": 28.2096, "lon": 83.9856},
    {"id": "biratnagar", "name": "Biratnagar", "province": "Koshi", "zone": "Eastern Terai", "elevation_m": 72, "lat": 26.4525, "lon": 87.2718},
    {"id": "nepalgunj", "name": "Nepalgunj", "province": "Lumbini", "zone": "Western Terai", "elevation_m": 150, "lat": 28.0500, "lon": 81.6167},
    {"id": "dhangadhi", "name": "Dhangadhi", "province": "Sudurpaschim", "zone": "Far-Western Terai", "elevation_m": 187, "lat": 28.6852, "lon": 80.6216},
    {"id": "jumla", "name": "Jumla", "province": "Karnali", "zone": "High-Hills", "elevation_m": 2363, "lat": 29.2747, "lon": 82.1838},
    {"id": "jomsom", "name": "Jomsom", "province": "Gandaki", "zone": "Trans-Himalayan Rain Shadow", "elevation_m": 2744, "lat": 28.7806, "lon": 83.7231},
    {"id": "namche", "name": "Namche Bazaar", "province": "Koshi", "zone": "High Himal", "elevation_m": 3440, "lat": 27.8069, "lon": 86.7140},
]


def fetch_json(url: str, timeout: int = 20) -> dict[str, Any]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def build_forecast_url(lat: float, lon: float) -> str:
    params = urllib.parse.urlencode(
        {
            "latitude": f"{lat:.4f}",
            "longitude": f"{lon:.4f}",
            "current": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,precipitation_probability_max",
            "timezone": "Asia/Kathmandu",
            "forecast_days": 7,
        }
    )
    return f"https://api.open-meteo.com/v1/forecast?{params}"


def build_aqi_url(lat: float, lon: float) -> str:
    params = urllib.parse.urlencode(
        {
            "latitude": f"{lat:.4f}",
            "longitude": f"{lon:.4f}",
            "current": "us_aqi,pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,ozone",
            "timezone": "Asia/Kathmandu",
        }
    )
    return f"https://air-quality-api.open-meteo.com/v1/air-quality?{params}"


def collect_station(station: dict[str, Any], timeout: int) -> dict[str, Any]:
    record: dict[str, Any] = {
        **station,
        "status": "ok",
        "current_weather": None,
        "daily_forecast": None,
        "air_quality": None,
        "errors": [],
    }
    try:
        fc = fetch_json(build_forecast_url(station["lat"], station["lon"]), timeout=timeout)
        record["current_weather"] = fc.get("current")
        record["daily_forecast"] = fc.get("daily")
        record["model_elevation_m"] = fc.get("elevation")
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        record["errors"].append(f"forecast: {exc}")

    try:
        aq = fetch_json(build_aqi_url(station["lat"], station["lon"]), timeout=timeout)
        record["air_quality"] = aq.get("current")
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        record["errors"].append(f"air_quality: {exc}")

    if record["current_weather"] is None and record["air_quality"] is None:
        record["status"] = "error"
    elif record["errors"]:
        record["status"] = "partial"
    return record


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Sync 7-day Open-Meteo weather forecasts and CAMS AQI for 8 Nepal climate stations."
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Destination JSON path.")
    parser.add_argument("--timeout", type=int, default=20, help="HTTP timeout in seconds per request.")
    parser.add_argument("--dry-run", action="store_true", help="Print planned endpoints without writing output.")
    args = parser.parse_args(argv)

    now_utc = datetime.now(timezone.utc)
    now_npt = now_utc.astimezone(NPT_TZ)

    if args.dry_run:
        print(f"[DRY-RUN] Would query Open-Meteo Forecast + CAMS AQI for {len(NEPAL_STATIONS)} Nepal stations:")
        for st in NEPAL_STATIONS:
            print(f"  - {st['name']} ({st['lat']}, {st['lon']}, {st['elevation_m']} m) -> {args.output}")
        return 0

    results = [collect_station(st, timeout=args.timeout) for st in NEPAL_STATIONS]
    ok_count = sum(1 for r in results if r["status"] in ("ok", "partial"))

    if ok_count == 0:
        print("ERROR: All Open-Meteo station fetches failed; preserving any existing snapshot.", file=sys.stderr)
        return 1

    payload = {
        "metadata": {
            "source": "Open-Meteo Forecast API & Open-Meteo CAMS Air Quality API",
            "license": "CC BY 4.0",
            "synced_utc": now_utc.isoformat(),
            "synced_npt": now_npt.isoformat(),
            "station_count": len(results),
            "successful_stations": ok_count,
            "data_kind": "live_api_snapshot",
            "caveat": (
                "Gridded NWP and ERA5/CAMS models smooth sharp Himalayan topography and can "
                "overestimate precipitation in trans-Himalayan rain-shadow stations such as Jomsom."
            ),
        },
        "stations": results,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = args.output.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp_path.replace(args.output)
    print(f"Synced Open-Meteo weather + AQI for {ok_count}/{len(results)} stations -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
