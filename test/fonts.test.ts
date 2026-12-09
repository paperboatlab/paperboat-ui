import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { brotliDecompressSync } from "node:zlib";

// The tables of a woff2 (its GSUB and cmap are stored as they are: only glyf, loca and hmtx are ever transformed).
function tables(file: string): Map<string, Buffer> {
  const b = readFileSync(file);
  assert.equal(b.toString("latin1", 0, 4), "wOF2");
  const KNOWN = [
    "cmap",
    "head",
    "hhea",
    "hmtx",
    "maxp",
    "name",
    "OS/2",
    "post",
    "cvt ",
    "fpgm",
    "glyf",
    "loca",
    "prep",
    "CFF ",
    "VORG",
    "EBDT",
    "EBLC",
    "gasp",
    "hdmx",
    "kern",
    "LTSH",
    "PCLT",
    "VDMX",
    "vhea",
    "vmtx",
    "BASE",
    "GDEF",
    "GPOS",
    "GSUB",
    "EBSC",
    "JSTF",
    "MATH",
    "CBDT",
    "CBLC",
    "COLR",
    "CPAL",
    "SVG ",
    "sbix",
    "acnt",
    "avar",
    "bdat",
    "bloc",
    "bsln",
    "cvar",
    "fdsc",
    "feat",
    "fmtx",
    "fvar",
    "gvar",
    "hsty",
    "just",
    "lcar",
    "mort",
    "morx",
    "opbd",
    "prop",
    "trak",
    "Zapf",
    "Silf",
    "Glat",
    "Gloc",
    "Feat",
    "Sill",
  ];
  let at = 48;
  const u128 = () => {
    let v = 0;
    for (;;) {
      const x = b[at++];
      v = v * 128 + (x & 127);
      if (!(x & 128)) return v;
    }
  };
  const dir: [string, number][] = [];
  for (let n = b.readUInt16BE(12); n > 0; n--) {
    const flags = b[at++];
    const tag = (flags & 63) === 63 ? b.toString("latin1", at, (at += 4)) : KNOWN[flags & 63];
    const length = u128(),
      version = flags >> 6;
    const transformed = tag === "glyf" || tag === "loca" ? version === 0 : version !== 0;
    dir.push([tag, transformed ? u128() : length]);
  }
  const data = brotliDecompressSync(b.subarray(at, at + b.readUInt32BE(20)));
  const out = new Map<string, Buffer>();
  let off = 0;
  for (const [tag, len] of dir) {
    out.set(tag, data.subarray(off, off + len));
    off += len;
  }
  return out;
}

// glyph id of each character, from the cmap's format 4 subtable
function glyphs(cmap: Buffer, chars: string): Map<string, number> {
  const n = cmap.readUInt16BE(2);
  for (let i = 0; i < n; i++) {
    const sub = cmap.subarray(cmap.readUInt32BE(4 + i * 8 + 4));
    if (sub.readUInt16BE(0) !== 4) continue;
    const segs = sub.readUInt16BE(6) / 2,
      ends = 14,
      starts = ends + segs * 2 + 2,
      deltas = starts + segs * 2,
      ranges = deltas + segs * 2;
    const out = new Map<string, number>();
    for (const ch of chars) {
      const c = ch.charCodeAt(0);
      for (let s = 0; s < segs; s++) {
        if (sub.readUInt16BE(ends + s * 2) < c) continue;
        const start = sub.readUInt16BE(starts + s * 2),
          ro = sub.readUInt16BE(ranges + s * 2);
        if (c < start) break;
        const g = ro === 0 ? c : sub.readUInt16BE(ranges + s * 2 + ro + (c - start) * 2);
        out.set(ch, (g + sub.readInt16BE(deltas + s * 2)) & 0xffff);
        break;
      }
    }
    return out;
  }
  throw new Error("no format 4 cmap");
}

// the glyphs a feature's single substitutions take in (lookup type 1, or 7 wrapping it)
function substituted(gsub: Buffer, feature: string): Set<number> {
  const feats = gsub.readUInt16BE(6),
    lookups = gsub.readUInt16BE(8);
  const ids: number[] = [];
  for (let i = 0, n = gsub.readUInt16BE(feats); i < n; i++) {
    if (gsub.toString("latin1", feats + 2 + i * 6, feats + 6 + i * 6) !== feature) continue;
    const f = feats + gsub.readUInt16BE(feats + 6 + i * 6);
    for (let k = 0, m = gsub.readUInt16BE(f + 2); k < m; k++) ids.push(gsub.readUInt16BE(f + 4 + k * 2));
  }
  const covered = new Set<number>();
  for (const id of ids) {
    const l = lookups + gsub.readUInt16BE(lookups + 2 + id * 2);
    const type = gsub.readUInt16BE(l);
    for (let k = 0, m = gsub.readUInt16BE(l + 4); k < m; k++) {
      let st = l + gsub.readUInt16BE(l + 6 + k * 2);
      if (type === 7) st += gsub.readUInt32BE(st + 4);
      else assert.equal(type, 1, `lookup type ${type}`);
      const cov = st + gsub.readUInt16BE(st + 2);
      if (gsub.readUInt16BE(cov) === 1)
        for (let j = 0, c = gsub.readUInt16BE(cov + 2); j < c; j++) covered.add(gsub.readUInt16BE(cov + 4 + j * 2));
      else
        for (let j = 0, c = gsub.readUInt16BE(cov + 2); j < c; j++) {
          const r = cov + 4 + j * 6;
          for (let g = gsub.readUInt16BE(r); g <= gsub.readUInt16BE(r + 2); g++) covered.add(g);
        }
    }
  }
  return covered;
}

// tabular-nums sets the readouts' digits in columns ("last run 0.3 s", a variable's [0.0, 1.0, …]); upstream Schibsted's
// tnum also swapped , . : ; # % for tabular-width glyphs, which spaced them out (scripts/fonts.py keeps the digits only)
test("the interface face's tabular figures are the digits only, not the punctuation", () => {
  const t = tables("src/fonts/schibsted-grotesk.woff2");
  const ids = glyphs(t.get("cmap")!, "0123456789,.:;#%");
  const tnum = substituted(t.get("GSUB")!, "tnum");
  for (const d of "0123456789") assert.ok(tnum.has(ids.get(d)!), `${d} is tabular`);
  for (const p of ",.:;#%") assert.ok(!tnum.has(ids.get(p)!), `${p} keeps its own width under tabular-nums`);
});

test("every face tokens.css loads is in src/fonts, with its licence", () => {
  const css = readFileSync("src/tokens.css", "utf8");
  const urls = [...css.matchAll(/url\("\.\/(fonts\/[^"]+)"\)/g)].map((m) => m[1]);
  assert.deepEqual(urls, [
    "fonts/schibsted-grotesk.woff2",
    "fonts/ibm-plex-mono-400.woff2",
    "fonts/ibm-plex-mono-400-italic.woff2",
    "fonts/ibm-plex-mono-500.woff2",
  ]);
  for (const u of urls) assert.equal(readFileSync(`src/${u}`).toString("latin1", 0, 4), "wOF2", u);
  for (const l of ["OFL-SchibstedGrotesk.txt", "OFL-IBMPlexMono.txt"])
    assert.match(readFileSync(`src/fonts/${l}`, "utf8"), /SIL Open Font License, Version 1\.1/);
});

// The owner's rule (2026-12-07): every UI string is the body face; Funnel Display (--font-brand) is only the logo (an
// app's wordmark: the bar's name and the About lockup) and Malachite's note headings, at every level
test("the UI is set in the body face; Funnel Display is --font-brand, used only by the wordmarks and Malachite's note headings", () => {
  const tokens = readFileSync("src/tokens.css", "utf8");
  assert.match(tokens, /--font-display: var\(--font-sans\);/);
  const named = tokens.split("\n").filter((l) => l.includes('"Funnel Display"'));
  assert.deepEqual(
    named.map((l) => l.trim().split(":")[0]),
    ["--font-brand"],
  );
  const css = readdirSync("src", { recursive: true })
    .filter((f) => String(f).endsWith(".css") && f !== "tokens.css")
    .map((f) => readFileSync(`src/${f}`, "utf8"))
    .join("\n");
  assert.doesNotMatch(css, /Funnel/);
  assert.deepEqual(
    css
      .split("\n")
      .filter((l) => l.includes("--font-brand"))
      .map((l) => l.split("{")[0].trim()),
    [".about-lockup", ".win > .bar .wm", '[data-app="malachite"] .cm-live .cm-lp-h', ".pb-reader-bar .wm small"],
  );
});

// The wordmark is "Paperboat" regular and the app's name semibold; the headings are semibold: both weights are loaded
test("tokens.css loads the Funnel Display weights the wordmark and the headings use", () => {
  const tokens = readFileSync("src/tokens.css", "utf8");
  const weights = [...tokens.matchAll(/@import "@fontsource\/funnel-display\/(\d+)\.css";/g)].map((m) => m[1]);
  assert.deepEqual(weights, ["400", "600"]);
  const ui = readFileSync("src/ui.css", "utf8");
  assert.match(ui, /\.about-lockup \{ font: 400 26px var\(--font-brand\);/);
  assert.match(ui, /\.about-lockup b \{ font-weight: 600; \}/);
  assert.match(ui, /\.win > \.bar \.wm \{ font: 600 /);
});
