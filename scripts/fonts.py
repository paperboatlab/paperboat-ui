#!/usr/bin/env python3
"""Writes src/fonts/schibsted-grotesk.woff2: the interface face (--font-sans) from Schibsted Grotesk's variable TTF.

usage: scripts/fonts.py <SchibstedGrotesk[wght].ttf>   (needs fontTools and brotli: pip install fonttools brotli)

Upstream: https://github.com/google/fonts/raw/main/ofl/schibstedgrotesk/SchibstedGrotesk%5Bwght%5D.ttf (OFL-1.1, no
Reserved Font Name, so a modified build may keep the name). Two changes, nothing else:
- the glyphs the apps can show: Latin, Latin Extended, Greek, punctuation, arrows, maths and the symbols the UI uses;
- its `tnum` keeps only the digits. Upstream, tnum also swaps , . : ; # % for tabular-width glyphs, so wherever the kit
  sets tabular-nums ("last run 0.3 s", a variable's [0.0, 1.0, …]) the punctuation spread out. Digits stay in columns.
IBM Plex Mono is shipped as IBM's own files (Reserved Font Name "Plex": a subset would be a modified version).
"""
import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

OUT = pathlib.Path(__file__).resolve().parent.parent / "src/fonts/schibsted-grotesk.woff2"
UNICODES = ("U+0000-024F,U+0259,U+02BB-02BC,U+02C6-02DD,U+0300-036F,U+0370-03FF,U+1E00-1EFF,U+2000-206F,"
            "U+2070-209F,U+20A0-20CF,U+2100-214F,U+2190-21FF,U+2200-22FF,U+2300-23FF,U+25A0-25FF")
DIGITS = {"zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"}


def digits_only_tnum(font: TTFont) -> None:
    gsub = font["GSUB"].table
    lookups = {i for r in gsub.FeatureList.FeatureRecord if r.FeatureTag == "tnum" for i in r.Feature.LookupListIndex}
    assert lookups, "no tnum feature: has upstream changed?"
    for i in lookups:
        for st in gsub.LookupList.Lookup[i].SubTable:
            st = getattr(st, "ExtSubTable", st)
            st.mapping = {g: t for g, t in st.mapping.items() if g in DIGITS}
            assert len(st.mapping) == 10, f"tnum maps {sorted(st.mapping)}: expected the ten digits"


def main(src: str) -> None:
    font = TTFont(src)
    digits_only_tnum(font)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=subset.parse_unicodes(UNICODES))
    sub.subset(font)
    font.flavor = "woff2"
    font.save(OUT)
    print(f"{OUT.relative_to(OUT.parent.parent.parent)}: {OUT.stat().st_size} bytes")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__.split("\n\n")[1])
    main(sys.argv[1])
