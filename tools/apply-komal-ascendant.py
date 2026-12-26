#!/usr/bin/env python3
"""Idempotently inject the Definitive 2.7.0 Ascendant layer.

The original game and all earlier additive layers (Atmosphere+, Definitive
2.2, Apex 2.3, Tactical 2.4, Cinematic 2.5 and Director's Cut 2.6.1) are
preserved. Only the backup allowlist entry for the new preference key is added,
then one marked inline script is placed immediately before </body> in the web
source and Android asset.
"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
TARGETS = [
    ROOT / "Komal-5.6.html",
    ROOT / "android-app" / "app" / "src" / "main" / "assets" / "Komal-5.6.html",
]
DEFINITIVE_SOURCE = ROOT / "upgrade" / "komal-definitive.js"
SOURCE = ROOT / "upgrade" / "komal-ascendant.js"
BEGIN = "<!-- KOMAL-ASCENDANT-BEGIN -->"
END = "<!-- KOMAL-ASCENDANT-END -->"
NEW_KEY = "komal-ascendant-prefs-v1"


def strip_block(html: str) -> str:
    while BEGIN in html and END in html:
        start = html.index(BEGIN)
        stop = html.index(END, start) + len(END)
        html = html[:start] + html[stop:]
    return html


def ensure_allowlist(text: str, label: str) -> str:
    if f"'{NEW_KEY}'" in text:
        return text
    marker = "    'komal-directors-prefs-v1': true\n  };"
    if marker not in text:
        raise SystemExit(f"ERROR: profile allowlist marker not found in {label}")
    replacement = (
        "    'komal-directors-prefs-v1': true,\n"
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
        '<script id="komal-ascendant-layer">\n'
        f"{js}\n"
        "</script>\n"
        f"{END}\n"
    )
    return html.replace("</body>", block + "</body>", 1)


def main() -> int:
    js = SOURCE.read_text(encoding="utf-8")
    if "</script" in js.lower():
        raise SystemExit("ERROR: add-on JS must not contain a closing script tag")
    if DEFINITIVE_SOURCE.exists():
        src = DEFINITIVE_SOURCE.read_text(encoding="utf-8")
        src2 = ensure_allowlist(src, str(DEFINITIVE_SOURCE.relative_to(ROOT)))
        if src2 != src:
            DEFINITIVE_SOURCE.write_text(src2, encoding="utf-8")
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
