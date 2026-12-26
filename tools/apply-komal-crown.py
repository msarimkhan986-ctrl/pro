#!/usr/bin/env python3
"""Idempotently inject the Definitive 2.9.0 Crown layer.

The original game and all earlier additive layers are preserved. Backup
allowlist entries for the new preference and slot keys are added once, then one
marked inline script is placed immediately before </body> in the web source and
the Android asset.
"""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
TARGETS = [
    ROOT / "Komal-5.6.html",
    ROOT / "android-app" / "app" / "src" / "main" / "assets" / "Komal-5.6.html",
]
DEFINITIVE_SOURCE = ROOT / "upgrade" / "komal-definitive.js"
SOURCE = ROOT / "upgrade" / "komal-crown.js"
BEGIN = "<!-- KOMAL-CROWN-BEGIN -->"
END = "<!-- KOMAL-CROWN-END -->"
NEW_KEYS = [
    "komal-crown-prefs-v1",
    "komal-crown-slot-1",
    "komal-crown-slot-2",
    "komal-crown-slot-3",
]


def strip_block(html: str) -> str:
    while BEGIN in html and END in html:
        start = html.index(BEGIN)
        stop = html.index(END, start) + len(END)
        html = html[:start] + html[stop:]
    return html


def ensure_allowlist(text: str, label: str) -> str:
    """Normalize the exact-profile allowlist block and add Crown keys.

    Works even if an earlier edit left entries without commas: keys are
    extracted individually and rewritten as one valid comma-separated block.
    """
    marker = "'komal-ascendant-prefs-v1': true"
    start = text.find(marker)
    if start < 0:
        raise SystemExit(f"ERROR: profile allowlist marker not found in {label}")
    stop = text.find("\n  };", start)
    if stop < 0:
        raise SystemExit(f"ERROR: profile allowlist end not found in {label}")
    block = text[start:stop]
    keys = re.findall(r"'([^']+)'\s*:\s*true", block)
    for key in NEW_KEYS:
        if key not in keys:
            keys.append(key)
    normalized = ",\n".join(f"    '{key}': true" for key in keys)
    updated = text[:start] + normalized + text[stop:]
    if updated != text:
        print(f"ALLOWLIST UPDATED: {label}")
    return updated


def inject(html: str, js: str) -> str:
    html = strip_block(html)
    if "</body>" not in html:
        raise SystemExit("ERROR: </body> not found")
    block = (
        f"{BEGIN}\n"
        '<script id="komal-crown-layer">\n'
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
