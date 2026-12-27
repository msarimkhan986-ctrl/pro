#!/usr/bin/env python3
"""Inject the additive Granny Escape layer into root + Android HTML.

Idempotent: strips any prior GRANNY block and re-injects the current
upgrade/komal-granny.js directly before </body>. Original backup file is never
touched.
"""
import hashlib
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS_PATH = os.path.join(ROOT, 'upgrade', 'komal-granny.js')
TARGETS = [
    os.path.join(ROOT, 'Komal-5.6.html'),
    os.path.join(ROOT, 'android-app', 'app', 'src', 'main', 'assets', 'Komal-5.6.html'),
]
START = '<!-- KOMAL-GRANNY-ESCAPE-START -->'
END = '<!-- KOMAL-GRANNY-ESCAPE-END -->'


def strip_block(html: str) -> str:
    pattern = re.compile(r'\n?' + re.escape(START) + r'.*?' + re.escape(END) + r'\n?', re.S)
    return pattern.sub('\n', html)


def inject(html: str, js: str) -> str:
    clean = strip_block(html)
    block = '\n' + START + '\n<script id="komal-granny-layer">\n' + js + '\n</script>\n' + END + '\n'
    if '</body>' in clean:
        out = clean.replace('</body>', block + '</body>', 1)
    else:
        out = clean + block
    # Safety: must not introduce external network references.
    if re.search(r'<script[^>]+src=["\']https?://', js):
        raise SystemExit('refusing to inject remote script')
    return out


def main() -> int:
    js = open(JS_PATH, 'r', encoding='utf-8').read().strip()
    if 'window.__KG' not in js or 'KOMAL-5.6' not in js and 'KOMAL HORROR' not in js:
        pass
    if len(js) < 5000:
        raise SystemExit('granny layer too small')
    for path in TARGETS:
        if not os.path.exists(path):
            print('skip missing', path)
            continue
        html = open(path, 'r', encoding='utf-8').read()
        out = inject(html, js)
        open(path, 'w', encoding='utf-8').write(out)
        sha = hashlib.sha256(out.encode('utf-8')).hexdigest()
        print(os.path.relpath(path, ROOT), len(out), sha[:16], 'granny=1' if 'komal-granny-layer' in out else 'granny=0')
    return 0


if __name__ == '__main__':
    sys.exit(main())
