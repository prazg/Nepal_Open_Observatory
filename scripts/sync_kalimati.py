#!/usr/bin/env python3
"""Daily wholesale prices from the Kalimati Fruits & Vegetable Market (KFVMDB).

KFVMDB (https://kalimatimarket.gov.np/price) has no versioned JSON API, but its public
price page serves the table for any date and prints that date in Bikram Sambat. This
Python 3.12 stdlib script reads the table and writes:

    data/agriculture/live_kalimati_snapshot.json   latest day, all commodities
    data/agriculture/live_kalimati_snapshot.csv    the same, as CSV
    data/agriculture/kalimati_history.json         average price per commodity over time

Dates come from the page itself, not from the clock, so a run on a day when the
market has not yet posted prices cannot label old prices as new. Each run also picks
up any of the last few days that an earlier run missed.

Usage:
    python scripts/sync_kalimati.py                            # latest day
    python scripts/sync_kalimati.py --backfill 2079-01 2083-08 # sample past BS months

Safety: a day is stored only if the page says it is for that day and lists at least
--min-rows prices. Otherwise the previous files stay as they are.
"""

from __future__ import annotations

import argparse
import csv
import http.cookiejar
import io
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from nepal_common import (  # noqa: E402
    BS_MONTH_DAYS,
    DEVANAGARI_DIGITS,
    NPT_TZ,
    REPO_ROOT,
    ad_to_bs,
    bs_to_ad,
    parse_bs_date_ne,
    read_json,
    write_json_atomic,
    write_text_atomic,
)

DATA_DIR = REPO_ROOT / "data" / "agriculture"
DEFAULT_JSON = DATA_DIR / "live_kalimati_snapshot.json"
DEFAULT_CSV = DATA_DIR / "live_kalimati_snapshot.csv"
DEFAULT_HISTORY = DATA_DIR / "kalimati_history.json"
KFVMDB_URL = "https://kalimatimarket.gov.np/price"
KFVMDB_ENGLISH_URL = "https://kalimatimarket.gov.np/lang/en"
BROWSER_UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 "
    "PrakritiNepalOpenObservatory/1.1 (+https://github.com/prazg/Nepal_Open_Observatory)"
)
SCHEMA_COLUMNS = ["date", "commodity", "commodity_en", "unit", "min_price", "max_price", "avg_price"]

KEEP_DAILY_DAYS = 400  # older days are thinned to about one per week
NETWORK_ERRORS = (urllib.error.URLError, TimeoutError, ConnectionError, OSError)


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
            self._current_row.append(" ".join("".join(self._current_cell).split()))
            self._in_cell = False
        elif t == "tr" and self._in_row:
            if self._current_row:
                self.rows.append(self._current_row)
            self._in_row = False

    def handle_data(self, data: str) -> None:
        if self._in_cell:
            self._current_cell.append(data)


# ---------------------------------------------------------------------------
# Parsing
# ---------------------------------------------------------------------------


def normalize_text(raw: str) -> str:
    """NFC form, without zero-width characters or repeated spaces."""
    text = unicodedata.normalize("NFC", raw)
    text = re.sub("[\u200b\u200c\u200d\ufeff]", "", text)
    return " ".join(text.split())


def normalize_unit(raw: str) -> str:
    """The page spells 'kg' at least five ways. Collapse them to kg / dozen / piece."""
    key = re.sub(r"[\s.]", "", normalize_text(raw)).lower()
    if key in {"केजी", "kg", "किलो", ""}:
        return "kg"
    if key in {"दर्जन", "doz", "dozen"}:
        return "dozen"
    if key in {"प्रतिगोटा", "प्रतिवटा", "गोटा", "1pc", "pc", "piece", "per1pc", "perpiece"}:
        return "piece"
    return normalize_text(raw)


def parse_npr_number(raw: str) -> float | None:
    match = re.search(r"(\d+(?:\.\d+)?)", raw.translate(DEVANAGARI_DIGITS).replace(",", ""))
    return round(float(match.group(1)), 2) if match else None


def parse_kalimati_html(html_text: str, obs_date: str) -> list[dict[str, Any]]:
    parser = SimpleTableParser()
    parser.feed(html_text)
    records: list[dict[str, Any]] = []
    for row in parser.rows:
        if len(row) < 5:
            continue
        commodity = normalize_text(row[0])
        low, high, avg = (parse_npr_number(cell) for cell in row[2:5])
        if not commodity or low is None or high is None or avg is None:
            continue
        if low <= 0 or high < low:
            continue
        records.append(
            {
                "date": obs_date,
                "commodity": commodity,
                "unit": normalize_unit(row[1]),
                "min_price": low,
                "max_price": high,
                "avg_price": avg,
            }
        )
    return records


def parse_page_date(html_text: str) -> tuple[int, int, int] | None:
    """The BS date the page says its table is for."""
    heading = re.search(r'class="bottom-head"[^>]*>([^<]+)<', html_text)
    return parse_bs_date_ne(heading.group(1)) if heading else None


# ---------------------------------------------------------------------------
# Fetching
# ---------------------------------------------------------------------------


class KalimatiClient:
    """One browsing session: the date form needs the page's cookie and token."""

    def __init__(self, url: str = KFVMDB_URL, timeout: int = 25) -> None:
        self.url = url
        self.timeout = timeout
        self._opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )
        self._opener.addheaders = [
            ("User-Agent", BROWSER_UA),
            ("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8"),
        ]
        self._token: str | None = None

    def _open(self, request: str | urllib.request.Request) -> str:
        with self._opener.open(request, timeout=self.timeout) as resp:
            return resp.read().decode("utf-8", errors="replace")

    def latest(self) -> str:
        page = self._open(self.url)
        match = re.search(r'name="_token"\s+value="([^"]+)"', page)
        self._token = match.group(1) if match else None
        return page

    def for_date(self, day: date) -> str:
        if self._token is None:
            self.latest()
        body = urllib.parse.urlencode({"_token": self._token or "", "datePricing": day.isoformat()})
        return self._open(
            urllib.request.Request(self.url, data=body.encode(), headers={"Referer": self.url})
        )

    def use_english(self) -> None:
        self._open(KFVMDB_ENGLISH_URL)
        self._token = None


def align_english_names(rows_ne: list[dict[str, Any]], rows_en: list[dict[str, Any]]) -> dict[str, str]:
    """Match the Nepali and English tables for one day, row by row.

    Both list the same commodities in the same order. Every price must agree, or no
    names are returned: a wrong translation is worse than a missing one.
    """
    if len(rows_ne) != len(rows_en):
        return {}
    price_keys = ("min_price", "max_price", "avg_price")
    if any(a[k] != b[k] for a, b in zip(rows_ne, rows_en) for k in price_keys):
        return {}
    return {a["commodity"]: b["commodity"] for a, b in zip(rows_ne, rows_en)}


def learn_english_names(days: list[date], timeout: int, delay: float = 0.0) -> dict[str, str]:
    """Fetch the given days in both languages and return {nepali: english}."""
    names: dict[str, str] = {}
    client_ne, client_en = KalimatiClient(timeout=timeout), KalimatiClient(timeout=timeout)
    client_en.use_english()
    for day in days:
        rows_ne = parse_kalimati_html(client_ne.for_date(day), day.isoformat())
        rows_en = parse_kalimati_html(client_en.for_date(day), day.isoformat())
        names.update(align_english_names(rows_ne, rows_en))
        time.sleep(delay)
    return names


# ---------------------------------------------------------------------------
# History file: {dates: [...], commodities: {ne: {en, unit, avg: [...]}}}
# ---------------------------------------------------------------------------


def empty_history() -> dict[str, Any]:
    return {"metadata": {}, "dates": [], "commodities": {}}


def load_history(path: Path) -> dict[str, Any]:
    data = read_json(path)
    if isinstance(data.get("dates"), list) and isinstance(data.get("commodities"), dict):
        return data
    return empty_history()


def add_day(history: dict[str, Any], day: str, records: list[dict[str, Any]]) -> None:
    """Insert or replace one day of average prices, keeping dates sorted."""
    dates: list[str] = history["dates"]
    commodities: dict[str, Any] = history["commodities"]
    if day in dates:
        index = dates.index(day)
    else:
        index = sum(1 for d in dates if d < day)
        dates.insert(index, day)
        for entry in commodities.values():
            entry["avg"].insert(index, None)
    for entry in commodities.values():
        entry["avg"][index] = None
    for record in records:
        entry = commodities.setdefault(
            record["commodity"],
            {"en": None, "unit": record["unit"], "avg": [None] * len(dates)},
        )
        entry["unit"] = record["unit"]
        value = record["avg_price"]
        entry["avg"][index] = int(value) if float(value).is_integer() else value


def thin_history(history: dict[str, Any], keep_daily_days: int = KEEP_DAILY_DAYS) -> None:
    """Keep every recent day, and about one a week before that, so the file stays small."""
    dates = history["dates"]
    if not dates:
        return
    cutoff = (date.fromisoformat(dates[-1]) - timedelta(days=keep_daily_days)).isoformat()
    keep: list[int] = []
    seen: set[tuple[int, int, int]] = set()
    for i, day in enumerate(dates):
        if day >= cutoff:
            keep.append(i)
            continue
        year, month, dom = ad_to_bs(date.fromisoformat(day))
        bucket = (year, month, min(3, (dom - 1) // 7))
        if bucket not in seen:
            seen.add(bucket)
            keep.append(i)
    if len(keep) == len(dates):
        return
    history["dates"] = [dates[i] for i in keep]
    for name in list(history["commodities"]):
        entry = history["commodities"][name]
        entry["avg"] = [entry["avg"][i] for i in keep]
        if all(v is None for v in entry["avg"]):
            del history["commodities"][name]


def dump_history(history: dict[str, Any]) -> str:
    """One line per commodity, so that daily commits stay small and readable."""
    dates = history["dates"]
    metadata = {
        "source": "Kalimati Fruits and Vegetable Market Development Board (KFVMDB)",
        "source_url": KFVMDB_URL,
        "currency": "NPR",
        "value": "Average wholesale price per unit on that day; null = not listed that day",
        "coverage": (
            f"Every day fetched in the last {KEEP_DAILY_DAYS} days; about one day a week before that"
        ),
        "first_date": dates[0] if dates else None,
        "last_date": dates[-1] if dates else None,
        "day_count": len(dates),
        "commodity_count": len(history["commodities"]),
        "data_kind": "measured_price_history",
    }
    compact = {"ensure_ascii": False, "separators": (",", ":")}
    lines = [
        f"  {json.dumps(name, ensure_ascii=False)}: {json.dumps(history['commodities'][name], **compact)}"
        for name in sorted(history["commodities"])
    ]
    return (
        '{\n"metadata": '
        + json.dumps(metadata, ensure_ascii=False, indent=2)
        + ',\n"dates": '
        + json.dumps(dates, separators=(",", ":"))
        + ',\n"commodities": {\n'
        + ",\n".join(lines)
        + "\n}\n}\n"
    )


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------


def backfill_days(first: str, last: str, today: date) -> list[list[date]]:
    """For each BS month, four target days, each with two later days to try if it is empty."""
    y0, m0 = (int(p) for p in first.split("-"))
    y1, m1 = (int(p) for p in last.split("-"))
    targets: list[list[date]] = []
    for year in range(y0, y1 + 1):
        for month in range(m0 if year == y0 else 1, (m1 if year == y1 else 12) + 1):
            length = BS_MONTH_DAYS[year][month - 1]
            for dom in (1, 8, 15, 22):
                days = [bs_to_ad(year, month, d) for d in range(dom, min(dom + 3, length + 1))]
                days = [d for d in days if d <= today]
                if days:
                    targets.append(days)
    return targets


def run_backfill(args: argparse.Namespace, today: date) -> int:
    targets = backfill_days(args.backfill[0], args.backfill[1], today)
    history = load_history(args.output_history)
    client = KalimatiClient(args.url, args.timeout)
    added = calendar_checked = 0
    calendar_mismatches: list[str] = []
    for number, candidates in enumerate(targets, 1):
        for day in candidates:
            if day.isoformat() in history["dates"]:
                break
            try:
                page = client.for_date(day)
            except NETWORK_ERRORS as exc:
                print(f"  {day}: {exc}", file=sys.stderr)
                client = KalimatiClient(args.url, args.timeout)
                time.sleep(args.delay * 4)
                continue
            printed = parse_page_date(page)
            if printed is not None:
                calendar_checked += 1
                if printed != ad_to_bs(day):
                    calendar_mismatches.append(f"{day}: page says {printed}, table says {ad_to_bs(day)}")
            records = parse_kalimati_html(page, day.isoformat())
            time.sleep(args.delay)
            if len(records) >= args.min_rows and (printed is None or printed == ad_to_bs(day)):
                add_day(history, day.isoformat(), records)
                added += 1
                break
        if number % 20 == 0:
            write_text_atomic(args.output_history, dump_history(history))
            print(f"  {number}/{len(targets)} targets, {added} days added", flush=True)
    write_text_atomic(args.output_history, dump_history(history))
    print(f"Backfill added {added} days; {len(history['dates'])} now in {args.output_history}")
    print(f"Calendar check: {calendar_checked} page dates compared, {len(calendar_mismatches)} mismatches")
    for line in calendar_mismatches:
        print(f"  {line}")
    return 0


def catch_up(client: KalimatiClient, history: dict[str, Any], today: date, args: argparse.Namespace) -> int:
    """Fetch recent days that are not in the history yet.

    The market posts prices during the morning and skips some days, so a run that is early,
    late or fails leaves a gap. This fills it the next time.
    """
    added = 0
    for back in range(args.catch_up_days, -1, -1):
        day = today - timedelta(days=back)
        if day.isoformat() in history["dates"]:
            continue
        try:
            page = client.for_date(day)
        except NETWORK_ERRORS as exc:
            print(f"  {day}: {exc}", file=sys.stderr)
            continue
        printed = parse_page_date(page)
        records = parse_kalimati_html(page, day.isoformat())
        # The page must say it is for the day that was asked for.
        if printed == ad_to_bs(day) and len(records) >= args.min_rows:
            add_day(history, day.isoformat(), records)
            added += 1
            args.latest_records = (day, printed, records)
        time.sleep(args.delay)
    return added


def missing_name_days(history: dict[str, Any]) -> list[date]:
    """The fewest days (greedy) that between them list every commodity with no English name."""
    missing = {n for n, e in history["commodities"].items() if not e.get("en")}
    days: list[date] = []
    while missing:
        best, covered = -1, set()
        for i in range(len(history["dates"])):
            here = {n for n in missing if history["commodities"][n]["avg"][i] is not None}
            if len(here) > len(covered):
                best, covered = i, here
        if best < 0:
            break
        days.append(date.fromisoformat(history["dates"][best]))
        missing -= covered
    return days


def fill_english_names(history: dict[str, Any], timeout: int, max_days: int, delay: float) -> int:
    days = missing_name_days(history)[:max_days]
    if not days:
        return 0
    names = learn_english_names(days, timeout, delay)
    filled = 0
    for name, entry in history["commodities"].items():
        if not entry.get("en") and names.get(name):
            entry["en"] = names[name]
            filled += 1
    return filled


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Fetch KFVMDB daily wholesale prices and keep a price history."
    )
    parser.add_argument("--url", default=KFVMDB_URL, help="KFVMDB price page URL.")
    parser.add_argument("--output-json", type=Path, default=DEFAULT_JSON, help="Output JSON path.")
    parser.add_argument("--output-csv", type=Path, default=DEFAULT_CSV, help="Output CSV path.")
    parser.add_argument("--output-history", type=Path, default=DEFAULT_HISTORY, help="History JSON path.")
    parser.add_argument("--timeout", type=int, default=25, help="HTTP timeout in seconds.")
    parser.add_argument("--min-rows", type=int, default=10, help="Minimum parsed rows required before writing.")
    parser.add_argument(
        "--backfill",
        nargs=2,
        metavar=("FIRST", "LAST"),
        help="Sample past BS months, for example 2079-01 2083-08, into the history file only.",
    )
    parser.add_argument("--learn-names", action="store_true", help="Only fill in missing English names.")
    parser.add_argument("--catch-up-days", type=int, default=7, help="How far back to look for missed days.")
    parser.add_argument("--delay", type=float, default=1.0, help="Seconds between requests.")
    parser.add_argument("--dry-run", action="store_true", help="Show the plan without fetching.")
    args = parser.parse_args(argv)

    now_utc = datetime.now(timezone.utc)
    now_npt = now_utc.astimezone(NPT_TZ)

    if args.dry_run:
        print("[DRY-RUN] Planned Kalimati KFVMDB daily price sync:")
        print(f"  - URL         : {args.url}")
        print("  - Obs. date   : read from the page (Bikram Sambat), converted to AD")
        print(f"  - Columns     : {', '.join(SCHEMA_COLUMNS)}")
        print(f"  - JSON Out    : {args.output_json}")
        print(f"  - CSV Out     : {args.output_csv}")
        print(f"  - History Out : {args.output_history}")
        if args.backfill:
            print(f"  - Backfill    : {len(backfill_days(*args.backfill, now_npt.date()))} target days")
        return 0

    if args.backfill:
        return run_backfill(args, now_npt.date())

    history = load_history(args.output_history)
    if args.learn_names:
        filled = fill_english_names(history, args.timeout, max_days=60, delay=args.delay)
        write_text_atomic(args.output_history, dump_history(history))
        print(f"Filled {filled} English names")
        return 0

    today = now_npt.date()
    client = KalimatiClient(args.url, args.timeout)
    args.latest_records = None
    try:
        client.latest()
    except NETWORK_ERRORS as exc:
        print(f"WARNING: Could not fetch KFVMDB page ({exc}); existing files left untouched.", file=sys.stderr)
        return 1

    added = catch_up(client, history, today, args)
    if args.latest_records is None:
        print(
            f"No new prices posted since {history['dates'][-1] if history['dates'] else 'the start'}. "
            "The market may be closed, or the page layout may have changed. Existing files left untouched.",
            file=sys.stderr,
        )
        # A quiet day is normal. A quiet week means the page has probably changed.
        newest = history["dates"][-1] if history["dates"] else "1970-01-01"
        return 0 if (today - date.fromisoformat(newest)).days < 7 else 1
    day, printed, records = args.latest_records
    obs_date = day.isoformat()

    try:
        fill_english_names(history, args.timeout, max_days=2, delay=args.delay)
    except NETWORK_ERRORS as exc:
        print(f"NOTE: English names not updated ({exc}).", file=sys.stderr)
    thin_history(history)
    for record in records:
        record["commodity_en"] = history["commodities"][record["commodity"]].get("en")

    payload = {
        "metadata": {
            "source": "Kalimati Fruits and Vegetable Market Development Board (KFVMDB)",
            "source_url": args.url,
            "synced_utc": now_utc.isoformat(),
            "synced_npt": now_npt.isoformat(),
            "observation_date_npt": obs_date,
            "observation_date_bs": "{}-{:02d}-{:02d}".format(*printed),
            "currency": "NPR",
            "schema": SCHEMA_COLUMNS,
            "row_count": len(records),
            "data_kind": "live_scraped_snapshot",
            "caveat": (
                "Read from KFVMDB's public daily HTML table; there is no versioned API. Units differ "
                "(kg, dozen, piece), so check the unit before comparing prices."
            ),
        },
        "prices": [{key: record[key] for key in SCHEMA_COLUMNS} for record in records],
    }
    write_json_atomic(args.output_json, payload)

    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=SCHEMA_COLUMNS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(payload["prices"])
    write_text_atomic(args.output_csv, buffer.getvalue())
    write_text_atomic(args.output_history, dump_history(history))

    print(
        f"Synced {len(records)} KFVMDB commodities for {obs_date}; "
        f"{added} day(s) added, {len(history['dates'])} in history"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
