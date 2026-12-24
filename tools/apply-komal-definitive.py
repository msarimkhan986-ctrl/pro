#!/usr/bin/env python3
"""Idempotently inject the Definitive Edition 2.0 layer into Komal-5.6.html.

The original verified game code and the existing Atmosphere+ block are never
rewritten. This add-on is inserted as one marked inline script block after the
Atmosphere+ block (immediately before </body>), so the Android WebView file
stays self-contained and fully offline. Re-running replaces only the marked
Definitive block.
"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "upgrade" / "komal-definitive.js"
TARGETS = [
    ROOT / "Komal-5.6.html",
    ROOT / "android-app" / "app" / "src" / "main" / "assets" / "Komal-5.6.html",
]
BEGIN = "<!-- KHX-DEFINITIVE:BEGIN Definitive Edition 2.0 offline upgrade -->"
END = "<!-- KHX-DEFINITIVE:END Definitive Edition 2.0 offline upgrade -->"


def main() -> int:
    js = SOURCE.read_text(encoding="utf-8").rstrip("\n")
    if "</script" in js.lower():
        print("ERROR: definitive script contains a closing script tag", file=sys.stderr)
        return 1
    block = f"{BEGIN}\n<script id=\"khx-definitive\">\n{js}\n</script>\n{END}"
    start = "<!-- KHX-DEFINITIVE:BEGIN"
    end = "<!-- KHX-DEFINITIVE:END Definitive Edition 2.0 offline upgrade -->"
    for target in TARGETS:
        html = target.read_text(encoding="utf-8")
        s = html.find(start)
        e = html.find(end)
        if s != -1 and e != -1 and e > s:
            html = html[:s] + block + html[e + len(end):]
        else:
            pos = html.rfind("</body>")
            if pos == -1:
                print(f"ERROR: </body> not found in {target}", file=sys.stderr)
                return 1
            html = html[:pos] + block + "\n" + html[pos:]
        target.write_text(html, encoding="utf-8")
        print(f"injected Definitive Edition 2.0 into {target.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
