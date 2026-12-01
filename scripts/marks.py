#!/usr/bin/env python3
"""Writes src/marks.ts: each app's mark at rest (src/marks/<app>/rest.webp) as a small data URI, for what must draw it
in its first frame with nothing to load (the morph's card: the page leaving and the page arriving draw the same
picture at once). Every folder in src/marks with a rest.webp: a new app's mark is a folder, then `npm run marks`."""
import base64, io, pathlib
from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
marks = sorted(p for p in (root / "src/marks").iterdir() if (p / "rest.webp").exists())
lines = []
for d in marks:
    out = io.BytesIO()
    Image.open(d / "rest.webp").resize((112, 112), Image.LANCZOS).save(out, "webp", quality=90)  # 56 px at 2x
    lines.append(f'  "{d.name}": "data:image/webp;base64,{base64.b64encode(out.getvalue()).decode()}",')
(root / "src/marks.ts").write_text(
    "// Written by scripts/marks.py (npm run marks) from src/marks/<app>/rest.webp: don't edit.\n"
    "/** Each app's mark at rest, 112 px, as a data URI: drawn in the first frame, nothing to load. */\n"
    "export const MARK_DATA: Readonly<Record<string, string>> = {\n" + "\n".join(lines) + "\n};\n")
