#!/usr/bin/env python3
"""Idempotently inject the Definitive 2.3.0 Apex layer into Komal-5.6.html.

The original game, Atmosphere+ and Definitive 2.2 blocks are never rewritten.
The add-on is inserted as one marked inline script block immediately before
</body>, so the Android WebView asset stays self-contained and fully offline.
Re-running replaces only the marked Apex block.
"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
TARGETS = [
    ROOT / "Komal-5.6.html",
    ROOT / "android-app" / "app" / "src" / "main" / "assets" / "Komal-5.6.html",
]
SOURCE = ROOT / "upgrade" / "komal-apex.js"
BEGIN = "<!-- KOMAL-APEX-BEGIN -->"
END = "<!-- KOMAL-APEX-END -->"


def strip_block(html: str) -> str:
    while BEGIN in html and END in html:
        start = html.index(BEGIN)
        stop = html.index(END, start) + len(END)
        html = html[:start] + html[stop:]
    return html


def inject(html: str, js: str) -> str:
    html = strip_block(html)
    if "</body>" not in html:
        raise SystemExit("ERROR: </body> not found")
    block = (
        f"{BEGIN}\n"
        '<script id="komal-apex-layer">\n'
        f"{js}\n"
        "</script>\n"
        f"{END}\n"
    )
    return html.replace("</body>", block + "</body>", 1)


def main() -> int:
    js = SOURCE.read_text(encoding="utf-8")
    if "</script" in js.lower():
        raise SystemExit("ERROR: add-on JS must not contain a closing script tag")
    targets = [p for p in TARGETS if p.exists()]
    missing = [p for p in TARGETS if not p.exists()]
    if missing:
        for p in missing:
            print("SKIP (not found):", p.relative_to(ROOT))
    if not targets:
        raise SystemExit("ERROR: no target HTML files found")
    for target in targets:
        html = target.read_text(encoding="utf-8")
        out = inject(html, js)
        target.write_text(out, encoding="utf-8")
        print("OK:", target.relative_to(ROOT), "bytes=", len(out.encode("utf-8")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
