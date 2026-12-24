#!/usr/bin/env python3
"""Puts index.html together out of src/. This is what `make build` runs.

src/page.html is the page with two gaps in it: {{style.css}} takes src/style.css, and
{{js}} takes every file in src/js in the order of their numbers, one after another, as
the one script they have always been. There is no bundler and nothing to install; what
comes out is still a single file that opens in a browser by itself.

The files are one script, so what one of them names at the top level all of them can see.
Three things are refused because each has gone wrong here before (see check):
  - two files naming the same function or variable, where the later silently wins
  - a file giving a new value to a variable another file declares
  - a change to a sprite finished by hand, rather than by commit() or changed()

The version number belongs to publish.py, so a build keeps the one index.html has.

    python3 tools/build.py            write index.html
    python3 tools/build.py --check    fail if index.html is not what src/ makes
"""

import base64
import glob
import hashlib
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


# what commit() and changed() do for everybody else, and the files that are that machinery
BY_HAND = re.compile(r"(?<![\w.])(touched|scheduleSave)\(")
MACHINERY = {"050-history.js", "150-checks.js", "180-board.js", "200-backup.js"}


def check(scripts):
    """Every way the files tread on each other, as lines to print."""
    wrong, owner, text = [], {}, {}
    for path in scripts:
        name = os.path.basename(path)
        # good enough to read names by: no // comment here holds code, and no string a comment
        text[name] = [re.sub(r"(^|\s)//.*", "", line) for line in read(path).split("\n")]
        for line in text[name]:
            found = re.match(r"(?:async )?(function|class|var|let|const) (.+)", line)
            if not found:
                continue
            names = [re.match(r"[\w$]+", found[2])[0]]
            if found[1] in ("var", "let"):
                # the rest of `var a = 0, b = null;`, leaving out what is inside brackets
                flat = found[2]
                while re.search(r"[(\[{][^()\[\]{}]*[)\]}]", flat):
                    flat = re.sub(r"[(\[{][^()\[\]{}]*[)\]}]", "", flat)
                names += re.findall(r", (\w+)(?= =|,|;)", flat)
            for n in names:
                if n in owner:
                    wrong.append("%s and %s both name %s" % (owner[n][0], name, n))
                else:
                    owner[n] = (name, found[1])
    variables = {n: where for n, (where, kind) in owner.items() if kind in ("var", "let")}
    if variables:
        put = re.compile(r"(?<![\w.$'-])(%s)(?: (?:[-+*|&]?=)(?![=>])|\+\+|--)" % "|".join(map(re.escape, variables)))
        before = re.compile(r"(?:\+\+|--)(%s)\b" % "|".join(map(re.escape, variables)))
        for name, lines in text.items():
            for i, line in enumerate(lines, 1):
                for n in put.findall(line) + before.findall(line):
                    # a local of the same name is somebody else
                    if variables[n] != name and not re.search(r"\b(?:var|let|const)\b[^;]*\b%s\b" % n, line):
                        wrong.append("%s:%d changes %s, which is %s's to change" % (name, i, n, variables[n]))
    for name, lines in text.items():
        for i, line in enumerate(lines, 1):
            if name not in MACHINERY and BY_HAND.search(line):
                wrong.append("%s:%d should call commit() or changed() instead of %s()" % (name, i, BY_HAND.search(line)[1]))
    return wrong


def policy(page):
    """What the browser lets the page do. The only scripts that run are the ones in the page,
    known by their hashes, so words that found their way into it as markup could not do
    anything; and the only place it can send anything is PixelLab."""
    scripts = re.findall(r"<script>(.*?)</script>", page, re.S)
    if len(scripts) != page.count("<script"):
        sys.exit("build: every script in src/page.html should be a plain <script>.")
    hashes = ["'sha256-%s'" % base64.b64encode(hashlib.sha256(s.encode("utf-8")).digest()).decode() for s in scripts]
    return "; ".join([
        "default-src 'none'",
        "script-src " + " ".join(hashes),
        "style-src 'unsafe-inline'",
        "img-src data: blob:",
        "connect-src https://api.pixellab.ai",
        "base-uri 'none'",
        "form-action 'none'",
    ])


def build(version=None):
    """The whole page as text."""
    scripts = sorted(glob.glob(os.path.join(SRC, "js", "*.js")))
    wrong = check(scripts)
    if wrong:
        sys.exit("build: src/js does not hold together.\n  " + "\n  ".join(wrong))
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
    return page.replace("{{policy}}", policy(page), 1)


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
