#!/usr/bin/env python3
"""Writes src/icons/marks.ts: each app's mark at rest (src/marks/<app>/rest.webp) as a small data URI, for what must draw it
in its first frame with nothing to load (the morph's card: the page leaving and the page arriving draw the same
picture at once). Every folder in src/marks with a rest.webp: a new app's mark is a folder, then `npm run marks`.
`--check` (CI): fails when src/icons/marks.ts is not what this writes."""
import base64, io, pathlib, re, sys
from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
out_file = root / "src/icons/marks.ts"
marks = sorted(p for p in (root / "src/marks").iterdir() if (p / "rest.webp").exists())
small = {d.name: Image.open(d / "rest.webp").convert("RGBA").resize((112, 112), Image.LANCZOS) for d in marks}  # 56 px at 2x

if "--check" in sys.argv:
    # src/icons/marks.ts as this script writes it: the same apps, each picture the same to the eye (encoders differ by a
    # byte or two between Pillow builds, so pixels are compared, not bytes)
    have = dict(re.findall(r'"([^"]+)": "data:image/webp;base64,([^"]+)"', out_file.read_text()))
    bad = sorted(set(have) ^ set(small))
    for app, im in small.items():
        if app in have:
            try: got = Image.open(io.BytesIO(base64.b64decode(have[app]))).convert("RGBA")
            except Exception: bad.append(app); continue
            on = lambda x: Image.alpha_composite(Image.new("RGBA", x.size, (128, 128, 128, 255)), x).tobytes()  # as drawn: hidden colour under clear pixels aside
            off = sum(abs(a - b) for a, b in zip(on(got), on(im))) / len(on(im)) if got.size == im.size else 255
            if off > 4: bad.append(app)   # webp at quality 90 is off by about 1 on average
    if bad: sys.exit(f"src/icons/marks.ts is out of date for {', '.join(bad)}: run npm run marks")
    print(f"src/icons/marks.ts: {len(small)} marks, as scripts/marks.py writes them")
    sys.exit(0)

lines = []
for name, im in small.items():
    out = io.BytesIO()
    im.save(out, "webp", quality=90)
    lines.append(f'  "{name}": "data:image/webp;base64,{base64.b64encode(out.getvalue()).decode()}",')
out_file.write_text(
    "// Written by scripts/marks.py (npm run marks) from src/marks/<app>/rest.webp: don't edit.\n"
    "/** Each app's mark at rest, 112 px, as a data URI: drawn in the first frame, nothing to load. */\n"
    "export const MARK_DATA: Readonly<Record<string, string>> = {\n" + "\n".join(lines) + "\n};\n")
