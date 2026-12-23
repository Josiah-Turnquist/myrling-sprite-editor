#!/usr/bin/env python3
"""Puts index.html together out of src/. This is what `make build` runs.

src/page.html is the page with two gaps in it: {{style.css}} takes src/style.css, and
{{js}} takes every file in src/js in the order of their numbers, one after another, as
the one script they have always been. There is no bundler and nothing to install; what
comes out is still a single file that opens in a browser by itself.

The version number belongs to publish.py, so a build keeps the one index.html has.

    python3 tools/build.py            write index.html
    python3 tools/build.py --check    fail if index.html is not what src/ makes
"""

import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")
INDEX = os.path.join(ROOT, "index.html")
VERSION = re.compile(r'<meta\s+name="myrling-version"\s+content="([^"]*)"')


def read(path):
    with open(path, encoding="utf-8", newline="") as f:
        return f.read()


def current_version():
    found = VERSION.search(read(INDEX)) if os.path.isfile(INDEX) else None
    return found.group(1) if found else "0"


def build(version=None):
    """The whole page as text."""
    scripts = sorted(glob.glob(os.path.join(SRC, "js", "*.js")))
    parts = {
        "{{version}}": version or current_version(),
        "{{style.css}}\n": read(os.path.join(SRC, "style.css")),
        "{{js}}\n": "".join(read(p) for p in scripts),
    }
    page = read(os.path.join(SRC, "page.html"))
    for gap, text in parts.items():
        if page.count(gap) != 1:
            sys.exit("build: src/page.html should have %s exactly once." % gap.strip())
        before, after = page.split(gap)
        page = before + text + after
    return page


def main():
    page = build()
    if os.path.isfile(INDEX) and read(INDEX) == page:
        print("index.html is up to date with src/")
        return
    if "--check" in sys.argv[1:]:
        sys.exit("build: index.html is not what src/ makes. Edit src/, then run make build.")
    temp = INDEX + ".building"
    with open(temp, "w", encoding="utf-8", newline="") as f:
        f.write(page)
    os.replace(temp, INDEX)
    print("index.html built from src/")


if __name__ == "__main__":
    main()
