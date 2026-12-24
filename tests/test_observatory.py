#!/usr/bin/env python3
"""Unit test suite for Prakriti Nepal · Nepal Open Observatory.

Runs strictly on Python 3.12 stdlib `unittest` (zero external pip installs):
    python -m unittest discover -s tests -v
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import nepal_common  # noqa: E402
import sync_firms_bipad  # noqa: E402
import sync_gbif_inat  # noqa: E402
import sync_kalimati  # noqa: E402
import validate  # noqa: E402
import verify_refs  # noqa: E402

FIXTURES = REPO_ROOT / "tests" / "fixtures"
NOW = datetime(2026, 12, 24, 18, 40, tzinfo=timezone.utc)


def fixture(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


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


class TestBikramSambatCalendar(unittest.TestCase):
    def test_python_and_javascript_tables_are_identical(self) -> None:
        source = (REPO_ROOT / "js" / "core" / "nepalCore.js").read_text(encoding="utf-8")
        javascript = {
            int(year): [int(n) for n in days.split(",")]
            for year, days in re.findall(r"^\s+(20\d\d): \[([\d, ]+)\]", source, re.M)
        }
        self.assertEqual(javascript, nepal_common.BS_MONTH_DAYS)

    def test_published_dates(self) -> None:
        for anchor in fixture("bs_calendar_anchors.json")["anchors"]:
            with self.subTest(event=anchor["event"], ad=anchor["ad"]):
                day = date.fromisoformat(anchor["ad"])
                self.assertEqual(nepal_common.ad_to_bs(day), tuple(anchor["bs"]))
                self.assertEqual(nepal_common.bs_to_ad(*anchor["bs"]), day)

    def test_reads_nepali_dates_as_the_market_prints_them(self) -> None:
        for text, expected in {
            "जानकारी - वि.सं. पुस ०९, २०८३": (2083, 9, 9),
            "जानकारी - वि.सं. मङ्सिर २९, २०८३": (2083, 8, 29),
            "जानकारी - वि.सं. फाल्गुण ०१, २०८२": (2082, 11, 1),
            "जानकारी - वि.सं. असोज १६, २०८१": (2081, 6, 16),
        }.items():
            with self.subTest(text=text):
                self.assertEqual(nepal_common.parse_bs_date_ne(text), expected)
        self.assertIsNone(nepal_common.parse_bs_date_ne("मूल्य उपलब्ध छैन"))


class TestInsideNepal(unittest.TestCase):
    def test_border_is_used_not_the_rectangle_around_it(self) -> None:
        self.assertTrue(nepal_common.in_nepal(27.7172, 85.3240))  # Kathmandu
        self.assertEqual(nepal_common.district_of(28.2096, 83.9856), ("Kaski", "Gandaki"))  # Pokhara
        for name, lat, lon in (
            ("Lucknow", 26.99911, 80.93511),  # was saved as a Nepal bird sighting
            ("Darjeeling", 27.0410, 88.2000),
            ("Gorakhpur district", 27.10, 83.40),
        ):
            with self.subTest(name):
                self.assertFalse(nepal_common.in_nepal(lat, lon))
        self.assertFalse(nepal_common.in_nepal(None, "x"))

    def test_point_between_district_shapes_gets_the_nearest_one(self) -> None:
        for lat, lon, district in (
            (27.7230, 85.5043, "Bhaktapur"),  # between Bhaktapur and Kathmandu
            (28.1995, 85.7992, "Rasuwa"),  # between Rasuwa and Sindhupalchok
            (26.7550, 85.2390, "Rautahat"),  # between Rautahat and the Indian border
        ):
            with self.subTest(district):
                self.assertTrue(nepal_common.in_nepal(lat, lon))
                inside = [n for n, _, g, _ in nepal_common._districts() if nepal_common.point_in_geometry(lat, lon, g)]
                self.assertEqual(inside, [], "no longer a gap; pick another point")
                self.assertEqual(nepal_common.district_of(lat, lon)[0], district)
        # Nearest is for gaps only: a point over the border has no district, even under 1 km from one.
        for lat, lon in ((28.1103, 86.7084), (26.7500, 85.2390), (27.0410, 88.2000)):
            self.assertFalse(nepal_common.in_nepal(lat, lon))
            self.assertIsNone(nepal_common.district_of(lat, lon))
        self.assertIsNone(nepal_common.district_of("x", None))


class TestFailedSourcesKeepOldData(unittest.TestCase):
    def test_failed_section_keeps_last_good_copy_and_its_age(self) -> None:
        previous = {
            "metadata": {"sections": {"fires": {"ok": True, "fetched_utc": "2026-12-20T00:00:00+00:00"}}},
            "fires": {"total": 12},
        }
        sections, status = nepal_common.merge_sections(
            previous, {"rivers": {"reporting": 3}}, {"fires": "timed out"}, ["fires", "rivers"], NOW
        )
        self.assertEqual(sections["fires"], {"total": 12})
        self.assertFalse(status["fires"]["ok"])
        self.assertEqual(status["fires"]["fetched_utc"], "2026-12-20T00:00:00+00:00")
        self.assertTrue(status["rivers"]["ok"])

    def test_section_that_never_worked_has_no_age(self) -> None:
        sections, status = nepal_common.merge_sections({}, {}, {"fires": "down"}, ["fires"], NOW)
        self.assertIsNone(sections["fires"])
        self.assertIsNone(status["fires"]["fetched_utc"])

    def test_empty_fire_feeds_count_as_a_failure(self) -> None:
        header = "latitude,longitude,bright_ti4,frp,acq_date,acq_time,confidence,daynight,satellite\n"
        original = sync_firms_bipad.fetch_text
        sync_firms_bipad.fetch_text = lambda url, timeout=0: header
        try:
            with self.assertRaises(ValueError):
                sync_firms_bipad.fetch_fires(timeout=1)
        finally:
            sync_firms_bipad.fetch_text = original

    def test_dead_source_is_reported(self) -> None:
        ages = validate.source_ages(REPO_ROOT, now=NOW + timedelta(days=400))
        self.assertTrue(all(age is None or age > 300 for age in ages.values()))


class TestGaugeParsing(unittest.TestCase):
    def test_only_recent_river_readings_are_kept_and_all_are_dated(self) -> None:
        rivers = sync_firms_bipad.parse_bipad_rivers(fixture("bipad_river_stations.json"), NOW)
        self.assertEqual((rivers["listed"], rivers["reporting"]), (4, 2))
        self.assertEqual([s["title"] for s in rivers["stations"]], ["Babai at Ghuiyabari", "No levels set"])
        self.assertTrue(all(s["measured_on"] for s in rivers["stations"]))

    def test_impossible_rain_is_rejected_by_name(self) -> None:
        rain = sync_firms_bipad.parse_bipad_rain(fixture("bipad_rain_stations.json"), NOW)
        self.assertEqual(rain["rejected_implausible"], ["Broken gauge"])
        self.assertEqual([s["title"] for s in rain["stations"]], ["Dry gauge", "Wet gauge"])

    def test_browser_and_sync_use_the_same_rain_limits(self) -> None:
        source = (REPO_ROOT / "js" / "core" / "hazardLogic.js").read_text(encoding="utf-8")
        block = re.search(r"MAX_PLAUSIBLE_RAIN_MM = \{([^}]*)\}", source).group(1)
        limits = {int(h): int(mm) for h, mm in re.findall(r"(\d+): (\d+)", block)}
        self.assertEqual(limits, sync_firms_bipad.MAX_PLAUSIBLE_RAIN_MM)


class TestKalimatiHistory(unittest.TestCase):
    @staticmethod
    def record(name: str, price: float) -> dict:
        return {"commodity": name, "unit": "kg", "avg_price": price}

    def test_days_stay_sorted_and_series_stay_aligned(self) -> None:
        history = sync_kalimati.empty_history()
        sync_kalimati.add_day(history, "2026-12-24", [self.record("a", 5)])
        sync_kalimati.add_day(history, "2026-12-20", [self.record("a", 4), self.record("b", 9.5)])
        sync_kalimati.add_day(history, "2026-12-24", [self.record("a", 6)])
        self.assertEqual(history["dates"], ["2026-12-20", "2026-12-24"])
        self.assertEqual(history["commodities"]["a"]["avg"], [4, 6])
        self.assertEqual(history["commodities"]["b"]["avg"], [9.5, None])

    def test_old_days_are_thinned_and_recent_days_kept(self) -> None:
        history = sync_kalimati.empty_history()
        first = date(2025, 1, 1)
        for i in range(600):
            sync_kalimati.add_day(history, (first + timedelta(days=i)).isoformat(), [self.record("a", i + 1)])
        sync_kalimati.thin_history(history, keep_daily_days=100)
        recent = [d for d in history["dates"] if d >= (first + timedelta(days=499)).isoformat()]
        self.assertEqual(len(recent), 101)
        self.assertLess(len(history["dates"]) - len(recent), 80)
        self.assertEqual(len(history["commodities"]["a"]["avg"]), len(history["dates"]))
        sync_kalimati.thin_history(history, keep_daily_days=100)  # doing it again changes nothing
        self.assertEqual(json.loads(sync_kalimati.dump_history(history))["dates"], history["dates"])

    def test_units_are_one_spelling_each(self) -> None:
        for raw in ("के जी", "के.जी", "के.जी.", "केजी", "के\u200d.जी", "KG", "Kg"):
            self.assertEqual(sync_kalimati.normalize_unit(raw), "kg", raw)
        self.assertEqual(sync_kalimati.normalize_unit("दर्जन"), "dozen")
        self.assertEqual(sync_kalimati.normalize_unit("प्रति गोटा"), "piece")

    def test_translations_need_matching_prices(self) -> None:
        row = {"min_price": 1.0, "max_price": 3.0, "avg_price": 2.0}
        nepali, english = [{"commodity": "अदुवा", **row}], [{"commodity": "Ginger", **row}]
        self.assertEqual(sync_kalimati.align_english_names(nepali, english), {"अदुवा": "Ginger"})
        english[0]["avg_price"] = 2.5
        self.assertEqual(sync_kalimati.align_english_names(nepali, english), {})


class TestReferences(unittest.TestCase):
    def test_wrong_paper_behind_a_doi_is_caught(self) -> None:
        ours = "Flowering phenology of tree rhododendron along an elevation gradient in two sites in the Eastern Himalayas"
        theirs = "MADD Knock-Down Enhances Doxorubicin and TRAIL Induced Apoptosis in Breast Cancer Cells"
        self.assertFalse(verify_refs.titles_match(ours, theirs))
        self.assertTrue(verify_refs.titles_match(ours, ours.upper() + "."))

    def test_repository_references_are_found(self) -> None:
        found = {r["doi"] for r in verify_refs.collect_references(REPO_ROOT)}
        self.assertIn("10.1007/s00484-012-0548-4", found)
        self.assertNotIn("10.1371/journal.pone.0056817", found)


class TestSyncScriptLogicAndCLI(unittest.TestCase):
    def test_inaturalist_place_is_nepal(self) -> None:
        self.assertEqual(sync_gbif_inat.INAT_NEPAL_PLACE_ID, 7335)
        for path in [*REPO_ROOT.glob("js/**/*.js"), *REPO_ROOT.glob("data/**/*.json"), *REPO_ROOT.glob("*.md")]:
            self.assertNotIn("place_id=6681", path.read_text(encoding="utf-8"), path.name)

    def test_validator_reports_a_missing_issue_form(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / ".github/ISSUE_TEMPLATE").mkdir(parents=True)
            (root / "js").mkdir()
            (root / ".github/ISSUE_TEMPLATE/real.yml").write_text("body:\n  - type: input\n    id: place\n")
            (root / "js/a.js").write_text(
                "generateGitHubIssueUrl('gone.yml', 'x');\ngenerateGitHubIssueUrl('real.yml', 'x', {\n    colour: 1,\n    place: 2,\n  });\n"
            )
            errors = validate.validate_issue_links(root)
        self.assertEqual(len(errors), 2)
        self.assertIn("gone.yml", errors[0])
        self.assertIn("colour", errors[1])

    def test_firms_csv_keeps_only_detections_inside_nepal(self) -> None:
        sample_csv = (
            "latitude,longitude,bright_ti4,frp,acq_date,acq_time,confidence,daynight,satellite\n"
            "27.5200,84.4200,331.4,12.8,2026-04-12,0745,n,D,N\n"
            "28.6139,77.2090,340.0,18.2,2026-04-12,0745,h,D,N\n"
        )
        rows = sync_firms_bipad.parse_firms_nepal(sample_csv)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["lat"], 27.52)
        self.assertEqual(rows[0]["lon"], 84.42)
        self.assertEqual(rows[0]["district"], "Chitawan")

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
