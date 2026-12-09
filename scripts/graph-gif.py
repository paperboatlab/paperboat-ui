# Makes the GIFs from scripts/graph-record.ts's frames: for each <size>-<theme> folder, before and after side by side
# (or after alone), one GIF frame per page frame at 20 ms (50 a second: GIF's finest that browsers keep).
#   python3 scripts/graph-gif.py <films dir> [scale]
import sys
from pathlib import Path

from PIL import Image, ImageDraw

films = Path(sys.argv[1])
scale = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
for film in sorted(p for p in films.iterdir() if p.is_dir()):
    sides = [s for s in ("before", "after") if (film / s).is_dir()]
    names = sorted(p.name for p in (film / sides[-1]).glob("*.png"))
    frames = []
    for name in names:
        shots = [Image.open(film / s / name).convert("RGB") for s in sides]
        w, h = shots[0].size
        sheet = Image.new("RGB", (w * len(shots) + 4 * (len(shots) - 1), h), (128, 128, 128))
        for i, (s, shot) in enumerate(zip(sides, shots)):
            ImageDraw.Draw(shot).text((12, 10), s, fill=(200, 60, 60))
            sheet.paste(shot, (i * (w + 4), 0))
        if scale != 1:
            sheet = sheet.resize((round(sheet.width * scale), round(sheet.height * scale)), Image.LANCZOS)
        frames.append(sheet.quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE))
    out = films / f"graph-{film.name}.gif"
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=20, loop=0, optimize=True)
    print(out, f"{out.stat().st_size / 1e6:.1f} MB")
