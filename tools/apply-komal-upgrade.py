#!/usr/bin/env python3
"""Idempotently inject the offline Atmosphere+ layer into Komal-5.6.html.

The original verified game code is never rewritten; the upgrade is inserted as
one marked inline script block immediately before the closing body tag, keeping
the Android WebView file self-contained and fully offline. Re-running replaces
only the marked block.
"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "upgrade" / "komal-upgrade.js"
TARGETS = [
    ROOT / "Komal-5.6.html",
    ROOT / "android-app" / "app" / "src" / "main" / "assets" / "Komal-5.6.html",
]
BEGIN = "<!-- KHX:BEGIN Atmosphere+ offline upgrade -->"
END = "<!-- KHX:END Atmosphere+ offline upgrade -->"


def inject(html: str, js: str) -> str:
    block = f"{BEGIN}\n<script>\n{js}\n</script>\n{END}\n"
    # Escape any accidental closing script sequence in the source for inline safety.
    if "</script" in js.lower():
        raise SystemExit("Upgrade JS must not contain a closing script tag")
    if html.count(BEGIN) > 1 or html.count(END) > 1:
        raise SystemExit("Corrupt upgrade markers: multiple BEGIN/END markers found")
    if BEGIN in html:
        start = html.index(BEGIN)
        end = html.index(END, start) + len(END)
        if end < len(html) and html[end] == "\n":
            end += 1
        return html[:start] + block + html[end:]
    idx = html.lower().rfind("</body>")
    if idx < 0:
        raise SystemExit("Closing </body> tag not found")
    return html[:idx] + block + html[idx:]


def main() -> int:
    js = SOURCE.read_text(encoding="utf-8").strip() + "\n"
    if not js.strip():
        raise SystemExit("Upgrade source is empty")
    for target in TARGETS:
        html = target.read_text(encoding="utf-8")
        updated = inject(html, js)
        target.write_text(updated, encoding="utf-8", newline="")
        print(f"injected {SOURCE.name} -> {target.relative_to(ROOT)} ({len(updated)} chars)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
