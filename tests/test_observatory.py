#!/usr/bin/env python3
"""Unit test suite for Prakriti Nepal · Nepal Open Observatory.

Runs strictly on Python 3.12 stdlib `unittest` (zero external pip installs):
    python -m unittest discover -s tests -v
"""

from __future__ import annotations

import json
import subprocess
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import sync_firms_bipad  # noqa: E402
import sync_kalimati  # noqa: E402
import validate  # noqa: E402


def dahal_hasegawa_intensity_mm_hr(duration_hours: float) -> float:
    """Dahal & Hasegawa (2008) Geomorphology Nepal rainfall I-D landslide threshold.

    Formula: I = 73.90 * D^(-0.79), where I is intensity (mm/h) and D is duration (hours).
    """
    if duration_hours <= 0:
        raise ValueError("Duration must be positive hours.")
    return 73.90 * (duration_hours ** -0.79)


class TestNepalBoundaries(unittest.TestCase):
    def test_districts_exact_count_77(self) -> None:
        districts = json.loads((REPO_ROOT / "data" / "geo" / "districts.json").read_text(encoding="utf-8"))
        self.assertEqual(districts.get("type"), "FeatureCollection")
        self.assertEqual(len(districts["features"]), 77)

    def test_local_units_753_plus_22(self) -> None:
        local_units = json.loads((REPO_ROOT / "data" / "geo" / "local_units.json").read_text(encoding="utf-8"))
        units = local_units["units"]
        local_levels = [v for v in units.values() if v.get("is_local_level") is True]
        special_areas = [v for v in units.values() if v.get("is_local_level") is False]
        self.assertEqual(len(local_levels), 753)
        self.assertEqual(len(special_areas), 22)
        self.assertEqual(len(units), 775)

    def test_validate_boundaries_helper(self) -> None:
        self.assertEqual(validate.validate_boundaries(REPO_ROOT), [])


class TestLandslideThresholdMath(unittest.TestCase):
    def test_dahal_hasegawa_24h_threshold(self) -> None:
        intensity_24h = dahal_hasegawa_intensity_mm_hr(24.0)
        cumulative_24h = intensity_24h * 24.0
        # 73.90 * 24^-0.79 = 6.0017... mm/h (~6.00 mm/h, ~144.04 mm in 24 h)
        self.assertAlmostEqual(intensity_24h, 6.00, places=2)
        self.assertAlmostEqual(cumulative_24h, 144.04, places=2)

    def test_dahal_hasegawa_monotonic_decay(self) -> None:
        i_1h = dahal_hasegawa_intensity_mm_hr(1.0)
        i_6h = dahal_hasegawa_intensity_mm_hr(6.0)
        i_24h = dahal_hasegawa_intensity_mm_hr(24.0)
        i_72h = dahal_hasegawa_intensity_mm_hr(72.0)
        self.assertAlmostEqual(i_1h, 73.90, places=2)
        self.assertGreater(i_1h, i_6h)
        self.assertGreater(i_6h, i_24h)
        self.assertGreater(i_24h, i_72h)

    def test_dahal_hasegawa_invalid_duration(self) -> None:
        with self.assertRaises(ValueError):
            dahal_hasegawa_intensity_mm_hr(0)


class TestNepalBoundingBox(unittest.TestCase):
    def test_points_inside_nepal(self) -> None:
        inside = [
            (27.7172, 85.3240),  # Kathmandu
            (27.9881, 86.9250),  # Sagarmatha / Mt. Everest
            (26.3700, 87.9900),  # Kechana Kalan, Jhapa
            (29.8400, 80.5400),  # Darchula
            (28.7806, 83.7231),  # Jomsom, Mustang
        ]
        for lat, lon in inside:
            with self.subTest(lat=lat, lon=lon):
                self.assertTrue(validate.is_in_nepal_bbox(lat, lon))

    def test_points_outside_nepal(self) -> None:
        outside = [
            (28.6139, 77.2090),  # New Delhi
            (29.6500, 91.1000),  # Lhasa
            (22.5726, 88.3639),  # Kolkata
            (0.0, 0.0),          # Null Island
            (True, 85.0),        # Boolean rejection
        ]
        for lat, lon in outside:
            with self.subTest(lat=lat, lon=lon):
                self.assertFalse(validate.is_in_nepal_bbox(lat, lon))


class TestCatalogAndDataIntegrity(unittest.TestCase):
    def test_catalog_datasets_tools_schema(self) -> None:
        catalog_path = REPO_ROOT / "data" / "catalog" / "datasets_tools.json"
        self.assertTrue(catalog_path.exists())
        data = json.loads(catalog_path.read_text(encoding="utf-8"))
        items = data.get("items", [])
        self.assertGreaterEqual(len(items), 36)

        expected_categories = {
            "Geospatial & Admin",
            "Agriculture & Markets",
            "Monsoon, Weather & Hazards",
            "Biodiversity & Bioacoustics",
            "Calendar & Civic-Tech Tools",
            "Scientific Benchmarks & DOIs",
        }
        seen_categories = {item["category"] for item in items}
        self.assertEqual(seen_categories, expected_categories)

        required_fields = {
            "id",
            "name",
            "category",
            "url",
            "endpoint",
            "format",
            "license",
            "auth",
            "corsBrowser",
            "description",
            "caveat",
        }
        ids = set()
        for item in items:
            self.assertTrue(required_fields.issubset(item.keys()), f"Missing fields in {item.get('id')}")
            self.assertNotIn(item["id"], ids, f"Duplicate catalog ID: {item['id']}")
            ids.add(item["id"])
            self.assertIn(item["auth"], {"None", "Free API Key", "Registration"})
            self.assertIn(item["corsBrowser"], {"Yes", "No/CI-Only", "N/A"})

    def test_all_data_json_valid_and_in_bbox(self) -> None:
        errors, count = validate.validate_data_json_files(REPO_ROOT)
        self.assertGreater(count, 0)
        self.assertEqual(errors, [], f"Data JSON validation errors: {errors}")

    def test_github_workflows_and_issue_templates(self) -> None:
        self.assertEqual(validate.validate_github_automation(REPO_ROOT), [])


class TestSyncScriptLogicAndCLI(unittest.TestCase):
    def test_firms_csv_nepal_bbox_filter(self) -> None:
        sample_csv = (
            "latitude,longitude,bright_ti4,frp,acq_date,acq_time,confidence,daynight,satellite\n"
            "27.5200,84.4200,331.4,12.8,2026-04-12,0745,n,D,N\n"
            "28.6139,77.2090,340.0,18.2,2026-04-12,0745,h,D,N\n"
        )
        rows = sync_firms_bipad.parse_firms_nepal(sample_csv)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["lat"], 27.52)
        self.assertEqual(rows[0]["lon"], 84.42)

    def test_kalimati_html_table_parser(self) -> None:
        sample_html = """
        <table>
          <thead><tr><th>Commodity</th><th>Unit</th><th>Minimum</th><th>Maximum</th><th>Average</th></tr></thead>
          <tbody>
            <tr><td>Tomato Big(Nepali)</td><td>Kg</td><td>Rs 55.00</td><td>Rs 65.00</td><td>Rs 60.00</td></tr>
            <tr><td>Potato Red</td><td>Kg</td><td>रू ४२</td><td>रू ४८</td><td>रू ४५</td></tr>
          </tbody>
        </table>
        """
        rows = sync_kalimati.parse_kalimati_html(sample_html, obs_date="2026-06-15")
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["commodity"], "Tomato Big(Nepali)")
        self.assertEqual(rows[0]["avg_price"], 60.0)
        self.assertEqual(rows[1]["min_price"], 42.0)
        self.assertEqual(rows[1]["max_price"], 48.0)

    def test_sync_scripts_dry_run_and_help(self) -> None:
        sync_scripts = [
            "sync_open_meteo.py",
            "sync_gbif_inat.py",
            "sync_firms_bipad.py",
            "sync_kalimati.py",
        ]
        for script_name in sync_scripts:
            script_path = SCRIPTS_DIR / script_name
            with self.subTest(script=script_name):
                res_help = subprocess.run(
                    [sys.executable, str(script_path), "--help"],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(res_help.returncode, 0, res_help.stderr)

                res_dry = subprocess.run(
                    [sys.executable, str(script_path), "--dry-run"],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(res_dry.returncode, 0, res_dry.stderr)
                self.assertIn("DRY-RUN", res_dry.stdout)

    def test_full_validator_cli(self) -> None:
        passed, summary = validate.run_all_checks(REPO_ROOT)
        self.assertTrue(passed, f"Validator failed: {summary}")


if __name__ == "__main__":
    unittest.main()
