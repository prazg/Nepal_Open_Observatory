#!/usr/bin/env python3
"""Best-effort daily price table fetcher for Kalimati Fruits & Vegetable Market (KFVMDB).

KFVMDB (https://kalimatimarket.gov.np/price) does not publish an official versioned
JSON REST API. This Python 3.12 stdlib script fetches the public daily wholesale
price page with a standard browser User-Agent, parses the 5-column HTML price table
into a standardized 6-column schema:
    date, commodity, unit, min_price, max_price, avg_price

Safety guarantee:
    Non-destructive failure mode! If upstream HTML markup shifts, returns HTTP 403/5xx,
    or yields fewer than 10 valid commodity rows, the script exits cleanly with a
    diagnostic message WITHOUT overwriting any existing snapshot file.

Outputs (on valid parse):
    data/agriculture/live_kalimati_snapshot.json
    data/agriculture/live_kalimati_snapshot.csv
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_JSON = REPO_ROOT / "data" / "agriculture" / "live_kalimati_snapshot.json"
DEFAULT_CSV = REPO_ROOT / "data" / "agriculture" / "live_kalimati_snapshot.csv"
KFVMDB_URL = "https://kalimatimarket.gov.np/price"
BROWSER_UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 "
    "PrakritiNepalOpenObservatory/1.0"
)
NPT_TZ = timezone(timedelta(hours=5, minutes=45))
SCHEMA_COLUMNS = ["date", "commodity", "unit", "min_price", "max_price", "avg_price"]

DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


class SimpleTableParser(HTMLParser):
    """Minimal stdlib HTML table extractor yielding rows of cell strings."""

    def __init__(self) -> None:
        super().__init__()
        self._in_row = False
        self._in_cell = False
        self._current_cell: list[str] = []
        self._current_row: list[str] = []
        self.rows: list[list[str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "tr":
            self._in_row = True
            self._current_row = []
        elif t in ("td", "th") and self._in_row:
            self._in_cell = True
            self._current_cell = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in ("td", "th") and self._in_cell:
            cell_text = " ".join("".join(self._current_cell).split())
            self._current_row.append(cell_text)
            self._in_cell = False
        elif t == "tr" and self._in_row:
            if self._current_row:
                self.rows.append(self._current_row)
            self._in_row = False

    def handle_data(self, data: str) -> None:
        if self._in_cell:
            self._current_cell.append(data)


def parse_npr_number(raw: str) -> float | None:
    normalized = raw.translate(DEVANAGARI_DIGITS)
    match = re.search(r"(\d+(?:\.\d+)?)", normalized.replace(",", ""))
    if not match:
        return None
    try:
        return round(float(match.group(1)), 2)
    except ValueError:
        return None


def parse_kalimati_html(html_text: str, obs_date: str) -> list[dict[str, Any]]:
    parser = SimpleTableParser()
    parser.feed(html_text)
    records: list[dict[str, Any]] = []

    for row in parser.rows:
        if len(row) < 5:
            continue
        commodity = row[0].strip()
        unit = row[1].strip()
        min_p = parse_npr_number(row[2])
        max_p = parse_npr_number(row[3])
        avg_p = parse_npr_number(row[4])
        if not commodity or min_p is None or max_p is None or avg_p is None:
            continue
        if min_p <= 0 or max_p < min_p:
            continue
        records.append(
            {
                "date": obs_date,
                "commodity": commodity,
                "unit": unit or "Kg",
                "min_price": min_p,
                "max_price": max_p,
                "avg_price": avg_p,
            }
        )
    return records


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Fetch and parse KFVMDB daily wholesale vegetable prices (safe non-destructive fallback)."
    )
    parser.add_argument("--url", default=KFVMDB_URL, help="KFVMDB price page URL.")
    parser.add_argument("--output-json", type=Path, default=DEFAULT_JSON, help="Output JSON path.")
    parser.add_argument("--output-csv", type=Path, default=DEFAULT_CSV, help="Output CSV path.")
    parser.add_argument("--timeout", type=int, default=25, help="HTTP timeout in seconds.")
    parser.add_argument("--min-rows", type=int, default=10, help="Minimum parsed rows required before writing.")
    parser.add_argument("--dry-run", action="store_true", help="Show planned URL and output schema without fetching.")
    args = parser.parse_args(argv)

    now_utc = datetime.now(timezone.utc)
    now_npt = now_utc.astimezone(NPT_TZ)
    obs_date = now_npt.date().isoformat()

    if args.dry_run:
        print("[DRY-RUN] Planned Kalimati KFVMDB daily price sync:")
        print(f"  - URL        : {args.url}")
        print(f"  - Obs Date   : {obs_date} (NPT)")
        print(f"  - Columns    : {', '.join(SCHEMA_COLUMNS)}")
        print(f"  - JSON Out   : {args.output_json}")
        print(f"  - CSV Out    : {args.output_csv}")
        return 0

    try:
        req = urllib.request.Request(
            args.url,
            headers={
                "User-Agent": BROWSER_UA,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-US,en;q=0.9,ne;q=0.8",
            },
        )
        with urllib.request.urlopen(req, timeout=args.timeout) as resp:
            html_text = resp.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, TimeoutError) as exc:
        print(f"WARNING: Could not fetch KFVMDB page ({exc}); existing snapshot left untouched.", file=sys.stderr)
        return 1

    records = parse_kalimati_html(html_text, obs_date=obs_date)
    if len(records) < args.min_rows:
        print(
            f"WARNING: Parsed only {len(records)} rows (< {args.min_rows}); upstream HTML layout may have "
            "shifted. Existing snapshot left untouched (non-destructive fail-safe).",
            file=sys.stderr,
        )
        return 1

    payload = {
        "metadata": {
            "source": "Kalimati Fruits and Vegetable Market Development Board (KFVMDB)",
            "source_url": args.url,
            "synced_utc": now_utc.isoformat(),
            "synced_npt": now_npt.isoformat(),
            "observation_date_npt": obs_date,
            "currency": "NPR",
            "schema": SCHEMA_COLUMNS,
            "row_count": len(records),
            "data_kind": "live_scraped_snapshot",
            "caveat": (
                "KFVMDB publishes daily HTML tables without a formal versioned API. "
                "Verify units (Kg vs Dozen/Piece) when calculating seasonal price changes."
            ),
        },
        "prices": records,
    }

    args.output_json.parent.mkdir(parents=True, exist_ok=True)
    tmp_json = args.output_json.with_suffix(".json.tmp")
    tmp_json.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp_json.replace(args.output_json)

    args.output_csv.parent.mkdir(parents=True, exist_ok=True)
    tmp_csv = args.output_csv.with_suffix(".csv.tmp")
    with tmp_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=SCHEMA_COLUMNS)
        writer.writeheader()
        writer.writerows(records)
    tmp_csv.replace(args.output_csv)

    print(f"Synced {len(records)} KFVMDB commodities -> {args.output_json} & {args.output_csv}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
