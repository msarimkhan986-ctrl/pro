#!/usr/bin/env python3
"""Idempotently inject the additive Definitive 2.9.1 (3.0) final polish layer.

The original game-file backup is never touched. Earlier additive layers remain
exactly in place; the script removes any previous marked block, adds the new
preference key to the checksummed-profile backup allowlist once, and inserts the
marked inline layer immediately before </body> in both the web game source and
the Android asset copy.
"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
TARGETS = [
    ROOT / "Komal-5.6.html",
    ROOT / "android-app" / "app" / "src" / "main" / "assets" / "Komal-5.6.html",
]
CROWN_SOURCE = ROOT / "upgrade" / "komal-crown.js"
SOURCE = ROOT / "upgrade" / "komal-crown-3.1.js"
BEGIN = "<!-- KOMAL-CROWN-3.1-BEGIN -->"
END = "<!-- KOMAL-CROWN-3.1-END -->"
NEW_KEY = "komal-crown-prefs-v1"


def strip_block(html: str) -> str:
    while BEGIN in html and END in html:
        start = html.index(BEGIN)
        stop = html.index(END, start) + len(END)
        html = html[:start] + html[stop:]
    return html


def ensure_allowlist(text: str, label: str) -> str:
    if f"'{NEW_KEY}'" in text:
        return text
    marker = "    'komal-ascendant-prefs-v1': true\n  };"
    if marker not in text:
        raise SystemExit(f"ERROR: profile allowlist marker not found in {label}")
    replacement = (
        "    'komal-ascendant-prefs-v1': true,\n"
        f"    '{NEW_KEY}': true\n"
        "  };"
    )
    print(f"ALLOWLIST UPDATED: {label}")
    return text.replace(marker, replacement, 1)


def inject(html: str, js: str) -> str:
    html = strip_block(html)
    if "</body>" not in html:
        raise SystemExit("ERROR: </body> not found")
    block = (
        f"{BEGIN}\n"
        '<script id="komal-crown-3-layer">\n'
        f"{js}\n"
        "</script>\n"
        f"{END}\n"
    )
    return html.replace("</body>", block + "</body>", 1)


def main() -> int:
    js = SOURCE.read_text(encoding="utf-8")
    if "</script" in js.lower():
        raise SystemExit("ERROR: add-on JS must not contain a closing script tag")
    if CROWN_SOURCE.exists():
        src = CROWN_SOURCE.read_text(encoding="utf-8")
        src2 = ensure_allowlist(src, str(CROWN_SOURCE.relative_to(ROOT)))
        if src2 != src:
            CROWN_SOURCE.write_text(src2, encoding="utf-8")
    targets = [p for p in TARGETS if p.exists()]
    missing = [p for p in TARGETS if not p.exists()]
    for p in missing:
        print("SKIP (not found):", p.relative_to(ROOT))
    if not targets:
        raise SystemExit("ERROR: no target HTML files found")
    for target in targets:
        html = target.read_text(encoding="utf-8")
        html = ensure_allowlist(html, str(target.relative_to(ROOT)))
        out = inject(html, js)
        target.write_text(out, encoding="utf-8")
        print("OK:", target.relative_to(ROOT), "bytes=", len(out.encode("utf-8")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
