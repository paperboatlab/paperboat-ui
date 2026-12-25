// Writes demo/reader-section.html, the Reader section of ui-example.html (§16, paperboat-ui#300 and #380): the kit's
// Reader drawn from demo/reader.tsx in headless Chromium, wide and at 480 px, and F1's docs window from demo/docs.tsx, as
// its own markup, with the CSS rules that match it (reader.css and the kit parts it stands on), scoped to `.rdx` so the
// example page's own styles stay out. The design documents hub's brand.jl reads the file into ui-example.html; `--page`
// also puts it into this repo's copy.
//   node scripts/reader-example.ts [--page]
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { build } from "esbuild";
import { CTRL, openChromium } from "../test/browser.ts";

const ROOT = path.join(import.meta.dirname, "..");
const OUT = path.join(ROOT, "demo", "reader-section.html");
process.chdir(ROOT);

// in the page: the rules that match an element of the frame (pseudo-classes and pseudo-elements aside), each selector
// scoped to `.rdx`; @media and @container kept round theirs; the overlay's keyframes
const COLLECT = (sel = ".pb-reader") => `(() => {
  const root = document.querySelector(${JSON.stringify(sel)}), els = [root, ...root.querySelectorAll("*")];
  const split = (sel) => { const out = []; let d = 0, cur = ""; for (const c of sel) { if (c === "(") d++; if (c === ")") d--; if (c === "," && !d) { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out; };
  const strip = (s) => s.replace(/::?(hover|focus-visible|focus|active|before|after|placeholder)\\b/g, "");
  const hits = (sel) => { try { const s = strip(sel); return s.trim() && els.some((e) => e.matches(s)); } catch { return false; } };
  const page = (s) => /^(html|:root|body|\\*)/.test(s.trim());
  const scope = (sel) => split(sel).map((s) => s.trim()).filter((s) => !page(s)).map((s) => ".rdx " + s).join(", ");
  const walk = (list) => { const got = [];
    for (const r of list) {
      if (r instanceof CSSStyleRule) {
        if (split(r.selectorText).some(hits)) { const s = scope(r.selectorText); if (s) got.push(s + " { " + r.style.cssText + " }"); }
      } else if (r instanceof CSSMediaRule || r instanceof CSSContainerRule) {
        const inner = walk(r.cssRules);
        if (inner.length) got.push((r instanceof CSSMediaRule ? "@media " : "@container ") + r.conditionText + " { " + inner.join(" ") + " }");
      } else if (r instanceof CSSKeyframesRule && r.name === "pb-panel-over") got.push(r.cssText);
    }
    return got; };
  return [...document.styleSheets].flatMap((sh) => walk(sh.cssRules));
})()`;

// Chrome writes `all: unset` out as every longhand: one declaration again
const tidy = (rule: string) => {
  const m = rule.match(/^(.*?\{ )(.*)( \})$/s);
  if (!m || !rule.includes("color-scheme: unset")) return rule;
  const keep = m[2]
    .split(";")
    .map((x) => x.trim())
    .filter((x) => x && !/: (unset|initial)$/.test(x));
  return `${m[1]}all: unset; ${keep.join("; ")};${m[3]}`;
};

const page = await openChromium("reader-example", { width: 1180, height: 600 });
const url = await page.bundle("demo/reader.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
// the stylesheet inline, so its rules can be read from a file:// page
const cssFile = fs.readdirSync(page.dir).find((f) => f.endsWith(".css"))!;
const cssText = fs.readFileSync(path.join(page.dir, cssFile), "utf8");
const rules = new Set<string>();
/** The page's stylesheet put inline, so its rules can be read from a file:// page. */
const inline = (text: string) =>
  page.ev(`(() => { const st = document.createElement("style"); st.textContent = ${JSON.stringify(text)};
    document.head.appendChild(st); document.querySelector("link[rel=stylesheet]").remove(); return true; })()`);
const shots: Record<string, string> = {};
async function draw(
  name: string,
  width: number,
  query: string,
  over = false,
  /** What to open before drawing (a key's menu, Search), and the floating part it opens, drawn with the frame. */
  open?: { act: () => Promise<void>; float: string },
) {
  await page.resize(width, 600);
  await page.navigate(`${url}?${query}`);
  await page.until('!!document.querySelector(".pb-reader-page")');
  await inline(cssText);
  await page.ev("document.fonts.ready.then(() => true)");
  await page.settle();
  if (over) {
    await page.key("b", CTRL);
    await page.settle();
  }
  if (open) await open.act();
  for (const r of await page.ev<string[]>(COLLECT())) rules.add(tidy(r));
  if (open) for (const r of await page.ev<string[]>(COLLECT(open.float))) rules.add(tidy(r));
  const float = open
    ? `<div class="rdx-over">${await page.ev<string>(`document.querySelector(${JSON.stringify(open.float)}).outerHTML`)}</div>`
    : "";
  shots[name] = asExample((await page.ev<string>(`document.querySelector(".pb-reader").outerHTML`)) + float, name);
}
/** Markup as the example page holds it: every mark (the lockup's, a guide's in a menu or a group's head) as it draws
 *  marks (its icon, its size), and the headings' ids its own. */
function asExample(html: string, name: string) {
  return html
    .replace(/<img class="app-mark"[^>]*>/g, (img) => {
      const app = img.match(/marks\/(\w+)\//)?.[1] ?? "malachite",
        size = img.match(/width="(\d+)"/)?.[1] ?? "26";
      return `<i class='ic ${app}' style='width:${size}px;height:${size}px;border-radius:22%'></i>`;
    })
    .replace(/<img class="pb-reader-icon"[^>]*>/g, "<i class='ic simplicial pb-reader-icon'></i>")
    .replace(/id="(ports|lag|check|see)"/g, `id="rdx-$1-${name}"`);
}
// F1's docs window (paperboat-ui#380): demo/docs.html after F1 on the lag block, served as an app serves it, so the
// reader in the frame is the window's; its markup is drawn in the iframe's place, as markup can't hold a frame
async function drawWindow() {
  await build({
    entryPoints: ["demo/docs.tsx", "demo/docsFrame.tsx"],
    bundle: true,
    format: "esm",
    outdir: path.join(page.dir, "out"),
    jsx: "automatic",
    logLevel: "silent",
    loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
  });
  for (const f of ["docs.html", "docs-frame.html"]) fs.copyFileSync(path.join("demo", f), path.join(page.dir, f));
  const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const server = http.createServer((req, res) => {
    const file = path.join(page.dir, path.normalize(new URL(req.url!, "http://x").pathname));
    if (!file.startsWith(page.dir) || !fs.existsSync(file) || !fs.statSync(file).isFile())
      return res.writeHead(404).end();
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    await page.resize(1180, 600);
    await page.navigate(`http://127.0.0.1:${(server.address() as AddressInfo).port}/docs.html`);
    await page.until('!!document.querySelector("[data-help]")');
    await page.ev(`(localStorage.clear(), document.querySelector('[data-help="simplicial.block.lag"]').focus(), true)`);
    await page.key("F1");
    const frame = 'document.querySelector(".pb-docs-frame")';
    await page.until(`!!${frame}?.contentDocument?.querySelector("#lag")`);
    await page.ev(`${frame}.contentDocument.fonts.ready.then(() => true)`);
    await page.settle();
    for (const sel of [".win", ".pb-docs-window"])
      for (const r of await page.ev<string[]>(COLLECT(sel))) rules.add(tidy(r));
    const inside = await page.ev<string[]>(`${frame}.contentWindow.eval(${JSON.stringify(COLLECT(".pb-reader"))})`);
    for (const r of inside) rules.add(tidy(r));
    // markup keeps no scroll position: the page is drawn that far up instead
    await page.ev(`(() => { const d = ${frame}.contentDocument, body = d.querySelector(".pb-reader-body");
      d.querySelector(".pb-reader-doc").style.marginTop = -body.scrollTop + "px"; body.scrollTop = 0; })()`);
    const reader = await page.ev<string>(`${frame}.contentDocument.querySelector(".pb-reader").outerHTML`);
    const app = await page.ev<string>(`document.querySelector(".win").outerHTML`);
    const over = (await page.ev<string>(`document.querySelector(".pb-docs-window").outerHTML`)).replace(
      /<iframe[^>]*><\/iframe>/,
      `<div class="pb-docs-frame rdx-frame">${asExample(reader, "docs")}</div>`,
    );
    shots.window = asExample(app, "docs")
      .replace(/<style>.*?<\/style>/s, "")
      .replace(/ style="height: 100vh;/, ' style="height: 100%;')
      .concat(over);
  } finally {
    server.close();
  }
}
try {
  await draw("wide", 1180, "");
  await draw("narrow", 480, "bar=hub");
  await draw("over", 480, "bar=hub", true);
  await draw("other", 1180, "page=stations/old-wiring-notes");
  // the docs site (paperboat-ui#330): a next build, the versions open; the guides at 480 px; search across guides
  const press = (sel: string) => async () => {
    await page.ev(`(document.querySelector(${JSON.stringify(sel)}).click(), true)`);
    await page.settle();
  };
  await draw("docs", 1180, "docs&version=next", false, { act: press(".pb-reader-version"), float: ".pop-float" });
  await draw("docsNarrow", 480, "docs&version=next", false, { act: press(".pb-reader-guides"), float: ".pop-float" });
  await draw("docsSearch", 1180, "docs", false, {
    act: async () => {
      await press(".pb-reader-search")();
      for (const c of "wir") await page.key(c);
      await page.settle();
    },
    float: ".search",
  });
  await drawWindow();
} finally {
  await page.close();
}

const css = [
  // --z-overlay is tokens.css's (the example page's copy of the tokens predates it)
  ".rdx { --z-overlay: 30; position: relative; height: 600px; border: 1px solid var(--line); border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-2); font: 13px var(--font-sans); color: var(--text); }",
  ".rdx *, .rdx *::before, .rdx *::after { box-sizing: border-box; }",
  "/* the example page's own section styles stay out of the frame */",
  ".rdx section { padding: 0; max-width: none; margin: 0; scroll-margin-top: 0; }",
  ".rdx-narrow { display: flex; flex-wrap: wrap; gap: 16px; }",
  ".rdx-narrow > figure { margin: 0; }",
  ".rdx-narrow figcaption { font: 11px var(--font-mono); color: var(--text-muted); margin: 0 0 6px; text-transform: uppercase; letter-spacing: .04em; }",
  ".rdx-narrow .rdx { width: 480px; }",
  "/* a key's menu and Search, floating over the frame they were opened in (in the app, over the window) */",
  ".rdx-over { position: absolute; inset: 0; z-index: 40; pointer-events: none; }",
  "div.rdx-over > :is(.pop-float, .search) { position: absolute; }",
  "/* the example page's own .search (its Search key) stays out */",
  "div.rdx-over > .search { all: unset; position: absolute; inset: 0; display: block; }",
  "/* the docs window in the example's box, at its right; the export's page drawn in the iframe's place */",
  ".rdx { --z-docs: 45; isolation: isolate; }",
  ".rdx > section.pb-docs-window { position: absolute; left: auto !important; right: 14px; }",
  ".rdx-frame { overflow: hidden; display: flex; }",
  ".rdx .rdx-frame > .pb-reader { height: auto; flex: 1; min-width: 0; }",
  ...rules,
].join("\n");

const section = `<section id="reader"><h2><span class="n">16</span>Reader</h2>
<p class="d">Malachite reader: a hub read as a book, with nothing to edit and no cell to run (malachite#276, the approved mockup malachite-reader-4ed7). Read mode, the site export and its embed, and F1's docs window all show this reader. <code>@paperboatlab/ui/reader</code> (<code>src/reader/</code>, <code>docs/reader.md</code>): <code>Reader</code>, <code>ReaderBar</code> and <code>ReaderLockup</code>, <code>ReaderContents</code>, <code>ReaderPage</code> and <code>PrevNext</code>, <code>OnThisPage</code>, and the pure half in <code>readerModel.ts</code>. The kit only draws it. Malachite builds the contents from the hub's toctree blocks and renders the notes. The frames below are the kit's own markup and <code>reader.css</code>, drawn from <code>demo/reader.html</code> by <code>scripts/reader-example.ts</code> (the note's styles stand in for Malachite's renderer).</p>
<style>/* paperboat-ui/src/reader/reader.css, with the kit's parts it stands on (the bar, panels, the file tree, the well, keys, tags) */
${css}
</style>
<div class="ds"><h3 class="sub">The frame <small class="mu">the default bar · Wiring a station</small></h3>
<div class="rdx">${shots.wide}</div>
<p class="tn">The bar: Malachite's mark and <b>Malachite reader</b> in Funnel Display ("reader" regular, muted), and the hub's name in a read-only well after the hub glyph (as in every app's workspace well); then Search (Ctrl K) and the Contents key (Ctrl B). A hub that names itself in <code>.paperboat/reader.toml</code> (<code>title</code>, <code>icon</code>) takes the lockup's place, its icon and title in Funnel Display, and the well goes. The contents, 272 px: Introduction (the start note, a Markdown note), the chapters by title with their carets, the page shown tinted, Other pages under a rule in muted ink, the page count in the head. The page in the bay: crumbs in mono with the <b>read only</b> tag, the note, previous and next as two cards, the path and "page 9 of 17" at its foot. On this page, 208 px: the heading being read in ink.</p>
<h3 class="sub">A narrow window (480 px) <small class="mu">the hub's own bar</small></h3>
<div class="rdx-narrow"><figure><figcaption>Folded</figcaption><div class="rdx">${shots.narrow}</div></figure><figure><figcaption>Contents over the page (Ctrl B)</figcaption><div class="rdx">${shots.over}</div></figure></div>
<p class="tn">The note keeps Malachite's 360 px (the kit's <code>usePanelFit</code>). When the contents don't fit beside it, they fold to their slim bar. A click on the slim bar, the Contents key or Ctrl B lays them over the page, and choosing a page there (or Esc, a click on the page, Ctrl B again) folds them again. On this page goes first. The bar fits as every app's does: the well folds first, then the keys show their icons.</p>
<h3 class="sub">An Other page <small class="mu">a note in no toctree</small></h3>
<div class="rdx">${shots.other}</div>
<p class="tn">An Other page has no previous or next, its crumbs are its own title, and its foot says "not in the contents". With <code>other_pages = "hidden"</code> the group is left out. Nothing here is a new colour, radius or shadow: the reader is the kit's frame, panels, file tree, well, keys and tags.</p>
<h3 class="sub">The docs site <small class="mu">a next build · the versions open</small></h3>
<div class="rdx">${shots.docs}</div>
<p class="tn">On paperboatlab.org the reader frames each guide with its own bar (the approved mockup malachite-reader-docs-3fa5, option B; paperboat-ui#330). The guide's lockup (<code>reader.toml</code>'s title and icon) opens the guides, and the version key after it opens the versions. Both are the kit's one dropdown control for this kind of choice, <code>PickKey</code>: the one chosen with a chevron, and a menu where each item has its mark, its name and a side note at the right. The versions are <b>next</b> (unreleased, in the accent's text), the releases newest first, and older sites. On a next build, a line under the bar says <b>Unreleased</b>, with a key to the released docs. It uses the token of the line an opened example shows when it offers Copy to workspace (<code>.example-banner</code>), not a colour of its own. The foot names the version.</p>
<h3 class="sub">The guides, 480 px · search across guides</h3>
<div class="rdx-narrow"><figure><figcaption>The guides (the lockup)</figcaption><div class="rdx">${shots.docsNarrow}</div></figure></div>
<div class="rdx" style="margin-top:16px">${shots.docsSearch}</div>
<p class="tn">Each guide is listed with its mark and the version it links to, then paperboatlab.org. Search (<code>ReaderSearch</code>) is the kit's Search as one list. This guide's results come first, in their groups (pages, headings, in the text). Each other guide's results follow, grouped by guide, with its mark and version in the group's head. They come from the site's merged search. The scopes are the kit's own: All guides, and This guide (Tab steps between them).</p>
<h3 class="sub">F1's docs window <small class="mu">in an app · F1 on the lag block</small></h3>
<div class="rdx">${shots.window}</div>
<p class="tn">An app whose docs are a Malachite hub ships the hub's site export and says where it is (<code>appDocs({ reader })</code>). F1 looks up the help id that has the focus in the export's <code>help.json</code> and opens <code>DocsWindow</code> at its page and heading: <code>simplicial.block.lag</code> opens "Wiring a station" at "The first-order lag". It floats over the app, is moved by its bar and sized by its edges, keeps its place and its page, and closes with Esc or ×. In it the reader takes its window form (<code>WindowReader</code>): one bar with the guide's mark and name, Search, Contents and ×. The contents, and On this page in a wide window, are folded away and open over the page. There is no version key, no "read only" tag and no page count: the foot says the note's path and the version. Over a dialog it stands beside it where there is room. F1, the Help menu's docs entry and Ctrl K open it; it has no key in the app's bar. A help id no note documents opens the start page. Nothing goes to a website.</p>
</div></section>
`;
fs.writeFileSync(OUT, section);
console.log(`${path.relative(ROOT, OUT)}: ${rules.size} rules, ${section.length} bytes`);

if (process.argv.includes("--page")) {
  const file = path.join(ROOT, "ui-example.html");
  const html = fs.readFileSync(file, "utf8");
  const a = html.indexOf('<section id="reader">');
  if (a < 0) throw new Error('ui-example.html has no <section id="reader">: rebuild it with brand.jl');
  const end = "</div></section>\n";
  const b = html.indexOf(end, a) + end.length;
  fs.writeFileSync(file, html.slice(0, a) + section + html.slice(b));
  console.log("ui-example.html: §16 written");
}
