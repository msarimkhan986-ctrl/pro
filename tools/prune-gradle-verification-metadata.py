#!/usr/bin/env python3
"""Remove Gradle verification-metadata components for dependency versions
that android-app/build.gradle overrides to a patched version at resolution time.

Gradle's metadata writer records both requested and selected versions for
overridden buildscript dependencies. Only the selected versions are on the
resolved classpath; keeping the stale entries makes vulnerability scanners
report obsolete artifacts.
"""
import re
import sys
from pathlib import Path

STALE = {
    ("io.netty", None, "4.1.93.Final"): "4.1.137.Final",
    ("com.google.guava", "guava", "32.0.1-jre"): "33.7.2-android",
    ("com.google.protobuf", "protobuf-java", "3.22.3"): "3.25.5",
    ("commons-io", "commons-io", "2.13.0"): "2.14.0",
    ("org.apache.commons", "commons-lang3", "3.14.0"): "3.18.0",
}
COMPONENT_RE = re.compile(r"^[ \t]*<component\b[^>]*>.*?</component>\r?\n", re.MULTILINE | re.DOTALL)
ATTR_RE = re.compile(r'\b(group|name|version)="([^"]*)"')


def main():
    if len(sys.argv) != 2:
        print(f"Usage: {sys.argv[0]} <verification-metadata.xml>", file=sys.stderr)
        return 2
    path = Path(sys.argv[1])
    text = path.read_text(encoding="utf-8")
    removed = []

    def replace(match):
        chunk = match.group(0)
        head = chunk.split(">", 1)[0]
        attrs = dict(ATTR_RE.findall(head))
        group = attrs.get("group")
        name = attrs.get("name")
        version = attrs.get("version")
        for (stale_group, stale_name, stale_version), replacement in STALE.items():
            if group == stale_group and version == stale_version and (stale_name is None or name == stale_name):
                removed.append(f"{group}:{name}:{version} -> {replacement}")
                return ""
        return chunk

    new_text = COMPONENT_RE.sub(replace, text)
    path.write_text(new_text, encoding="utf-8")
    if removed:
        print(f"Removed {len(removed)} superseded verification-metadata components:")
        for entry in sorted(removed):
            print(f"  {entry}")
    else:
        print("No superseded verification-metadata components present")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
