#!/usr/bin/env python3
"""Keep the offline file lists in sw.js complete, and stamp its version when deploying.

    python scripts/build_sw.py           rewrite the lists in sw.js from the files present
    python scripts/build_sw.py --check   exit 1 if a file is missing from the lists (CI)
    python scripts/build_sw.py --stamp   also set VERSION to a hash of the app files (deploy)

Run the first form after adding or removing a script, stylesheet, icon or data file.
"""

from __future__ import annotations

import argparse
import hashlib
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

# Rewritten by the daily sync, so they are fetched from the network first.
SNAPSHOT_FILES = [
    "data/agriculture/kalimati_history.json",
    "data/agriculture/live_kalimati_snapshot.json",
    "data/biodiversity/live_occurrences_snapshot.json",
    "data/monsoon/live_hazards_snapshot.json",
    "data/monsoon/live_weather_snapshot.json",
]
APP_PATTERNS = ["css/*.css", "js/**/*.js", "icons/icon-192.png", "data/**/*.json"]


def app_files(root: Path = REPO_ROOT) -> list[str]:
    found = {"index.html", "manifest.webmanifest"}
    for pattern in APP_PATTERNS:
        found.update(p.relative_to(root).as_posix() for p in root.glob(pattern) if p.is_file())
    return sorted(found - set(SNAPSHOT_FILES))


def _list_block(name: str, paths: list[str]) -> str:
    return f"const {name} = [\n" + "".join(f"  './{p}',\n" for p in paths) + "];"


def render(source: str, root: Path = REPO_ROOT, version: str | None = None) -> str:
    # './' is the address people actually visit; index.html is the same page.
    blocks = {"APP_FILES": ["", *app_files(root)], "SNAPSHOT_FILES": SNAPSHOT_FILES}
    for name, paths in blocks.items():
        source, count = re.subn(rf"const {name} = \[.*?\];", lambda _: _list_block(name, paths), source, flags=re.S)
        if count != 1:
            raise SystemExit(f"sw.js: could not find the {name} list")
    if version:
        source = re.sub(r"const VERSION = '[^']*';", f"const VERSION = '{version}';", source)
    return source


def content_version(root: Path = REPO_ROOT) -> str:
    digest = hashlib.sha256()
    for path in app_files(root):
        digest.update(path.encode() + b"\0" + (root / path).read_bytes() + b"\0")
    return digest.hexdigest()[:12]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Maintain the offline file lists in sw.js.")
    parser.add_argument("--check", action="store_true", help="Fail if the lists are out of date.")
    parser.add_argument("--stamp", action="store_true", help="Set VERSION from the app files' contents.")
    args = parser.parse_args(argv)

    path = REPO_ROOT / "sw.js"
    current = path.read_text(encoding="utf-8")
    updated = render(current, version=content_version() if args.stamp else None)
    if args.check:
        if updated != current:
            print("sw.js is out of date. Run: python scripts/build_sw.py", file=sys.stderr)
            return 1
        print(f"sw.js lists all {len(app_files())} app files and {len(SNAPSHOT_FILES)} snapshots.")
        return 0
    path.write_text(updated, encoding="utf-8")
    print(f"sw.js: {len(app_files())} app files" + (f", version {content_version()}" if args.stamp else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
