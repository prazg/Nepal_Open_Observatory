#!/usr/bin/env python3
"""Check that every DOI in data/ and the docs leads to the paper it is cited for.

    python scripts/verify_refs.py

Each DOI is looked up in Crossref, then DataCite. Where the repository also gives a title
or year, they are compared with the registered ones. Exit status 1 means that a DOI is not
registered, or belongs to a different paper. A lookup that fails for network reasons is
reported but is not an error.
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Iterator

sys.path.insert(0, str(Path(__file__).resolve().parent))

from nepal_common import REPO_ROOT, USER_AGENT  # noqa: E402

DOI_PATTERN = re.compile(r"10\.\d{4,9}/[^\s\"'`<>\]|,;)]+")


def _walk(node: Any) -> Iterator[dict[str, Any]]:
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from _walk(value)
    elif isinstance(node, list):
        for value in node:
            yield from _walk(value)


def collect_references(root: Path = REPO_ROOT) -> list[dict[str, Any]]:
    """Unique DOIs, with the cited title and year where the data gives them."""
    found: dict[str, dict[str, Any]] = {}
    for path in sorted(root.glob("data/**/*.json")):
        if path.name.startswith("live_"):
            continue
        for node in _walk(json.loads(path.read_text(encoding="utf-8"))):
            if isinstance(node.get("doi"), str):
                doi = node["doi"].lower()
                found.setdefault(doi, {"doi": doi, "file": path.relative_to(root).as_posix()}).update(
                    {k: node[k] for k in ("title", "year") if node.get(k)}
                )
    for path in [*sorted(root.glob("data/**/*.json")), *sorted(root.glob("*.md")), root / ".zenodo.json"]:
        if path.name.startswith("live_") or not path.exists():
            continue
        for match in DOI_PATTERN.finditer(path.read_text(encoding="utf-8")):
            doi = match.group(0).rstrip(".*:").lower()
            found.setdefault(doi, {"doi": doi, "file": path.relative_to(root).as_posix()})
    return sorted(found.values(), key=lambda r: r["doi"])


def _plain(title: str) -> str:
    return " ".join(re.sub(r"[^\w\s]", " ", re.sub(r"<[^>]+>", "", title)).lower().split())


def titles_match(cited: str, registered: str) -> bool:
    a, b = _plain(cited), _plain(registered)
    return a in b or b in a or difflib.SequenceMatcher(None, a, b).ratio() >= 0.85


def _get(url: str) -> dict[str, Any] | None:
    """The JSON at url, or None if the service says there is no such record."""
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            if exc.code != 429 or attempt == 2:
                raise
            time.sleep(5 * (attempt + 1))
    return None


def look_up(doi: str) -> dict[str, Any] | None:
    quoted = urllib.parse.quote(doi)
    record = _get(f"https://api.crossref.org/works/{quoted}")
    if record:
        message = record["message"]
        return {"title": (message.get("title") or [""])[0], "year": message["issued"]["date-parts"][0][0]}
    record = _get(f"https://api.datacite.org/dois/{quoted}")
    if record:
        attributes = record["data"]["attributes"]
        return {"title": attributes["titles"][0]["title"], "year": attributes["publicationYear"]}
    return None


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(description="Check that each DOI leads to the paper it is cited for.").parse_args(argv)
    wrong = 0
    references = collect_references()
    for ref in references:
        try:
            actual = look_up(ref["doi"])
        except (urllib.error.URLError, TimeoutError, OSError, ValueError, KeyError) as exc:
            print(f"?  {ref['doi']}: could not be checked ({exc})")
            continue
        problems = []
        if actual is None:
            problems.append("is not registered")
        else:
            if ref.get("title") and not titles_match(ref["title"], actual["title"]):
                problems.append(f"is cited as '{ref['title']}'")
            # Online and print years often differ by one.
            if ref.get("year") and actual["year"] and abs(int(ref["year"]) - int(actual["year"])) > 1:
                problems.append(f"is cited as {ref['year']}, registered as {actual['year']}")
        wrong += bool(problems)
        mark = "X " if problems else "ok"
        print(f"{mark} {ref['doi']} -> {actual['title'] if actual else '-'} [{ref['file']}]")
        for problem in problems:
            print(f"     {problem}")
        time.sleep(1)
    print(f"{len(references)} references, {wrong} wrong")
    return 1 if wrong else 0


if __name__ == "__main__":
    raise SystemExit(main())
