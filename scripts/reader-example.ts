// Writes demo/reader-section.html, the Reader section of ui-example.html (§16, paperboat-ui#300 and #301): the kit's
// Reader drawn from demo/reader.tsx in headless Chromium, wide and at 480 px, and F1's docs panel from demo/docs.tsx, as
// its own markup, with the CSS rules that match it (reader.css and the kit parts it stands on), scoped to `.rdx` so the
// example page's own styles stay out. The design documents hub's brand.jl reads the file into ui-example.html; `--page`
// also puts it into this repo's copy.
//   node scripts/reader-example.ts [--page]
import fs from "node:fs";
import path from "node:path";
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
const cssOf = (entry: string) => fs.readFileSync(path.join(page.dir, `${entry}.css`), "utf8");
const shots: Record<string, string> = {};
async function draw(name: string, width: number, query: string, over = false) {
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
  for (const r of await page.ev<string[]>(COLLECT())) rules.add(tidy(r));
  shots[name] = (await page.ev<string>(`document.querySelector(".pb-reader").outerHTML`))
    // the marks as the example page draws them (its embedded icons), and the headings' ids its own
    .replace(
      /<img class="app-mark"[^>]*>/g,
      "<i class='ic malachite' style='width:26px;height:26px;border-radius:22%'></i>",
    )
    .replace(/<img class="pb-reader-icon"[^>]*>/g, "<i class='ic simplicial pb-reader-icon'></i>")
    .replace(/id="(ports|lag|check|see)"/g, `id="rdx-$1-${name}"`);
}
// F1's docs panel (paperboat-ui#301): demo/docs.html after F1 on the lag block, the frame's page (demo/docsFrame.tsx,
// standing in for the export's `?embed&bare` page) drawn in the iframe's place, as markup can't hold a frame
async function drawDocs() {
  const frameUrl = await page.bundle("demo/docsFrame.tsx", { body: "margin:0;height:100vh" });
  await page.resize(420, 600);
  await page.navigate(`${frameUrl}?page=stations/wiring&embed&bare`);
  await page.until('!!document.querySelector(".pb-reader-page")');
  await inline(cssOf("docsFrame"));
  await page.ev("document.fonts.ready.then(() => true)");
  for (const r of await page.ev<string[]>(COLLECT(".demo-bare"))) rules.add(tidy(r));
  // the demo's own <style> stays out: its rules are collected above, scoped
  const frame = (await page.ev<string>(`document.querySelector(".demo-bare").outerHTML`))
    .replace(/<style>.*?<\/style>/s, "")
    .replace(/id="(ports|lag|check|see)"/g, 'id="rdx-$1-docs"');
  const appUrl = await page.bundle("demo/docs.tsx", { body: "margin:0;height:100vh" });
  await page.resize(1180, 600);
  await page.navigate(`${appUrl}?test`);
  await page.until('!!document.querySelector(".pb-docs-key")');
  await page.ev(`(document.querySelector('[data-help="simplicial.block.lag"]').focus(), true)`);
  await page.key("F1");
  await page.until('(document.querySelector(".pb-docs-foot")?.textContent ?? "").includes("page 9 of 17")');
  await inline(cssOf("docs"));
  await page.ev("document.fonts.ready.then(() => true)");
  await page.settle();
  for (const r of await page.ev<string[]>(COLLECT(".win"))) rules.add(tidy(r));
  shots.docs = (await page.ev<string>(`document.querySelector(".win").outerHTML`))
    .replace(/<style>.*?<\/style>/s, "")
    .replace(/ style="height: 100vh;/, ' style="height: 100%;')
    .replace(/<iframe[^>]*><\/iframe>/, `<div class="pb-docs-frame rdx-frame">${frame}</div>`);
}
try {
  await draw("wide", 1180, "");
  await draw("narrow", 480, "bar=hub");
  await draw("over", 480, "bar=hub", true);
  await draw("other", 1180, "page=stations/old-wiring-notes");
  await drawDocs();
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
  "/* the docs panel's frame: the export's page drawn in the iframe's place */",
  ".rdx-frame { overflow: hidden; display: flex; }",
  ".rdx .rdx-frame > .demo-bare { height: auto; flex: 1; min-width: 0; }",
  ...rules,
].join("\n");

const section = `<section id="reader"><h2><span class="n">16</span>Reader</h2>
<p class="d">Malachite reader: a hub read as a book, with nothing to edit and no cell to run (malachite#276, the approved mockup malachite-reader-4ed7). Read mode, the site export and its embed, and F1's docs panel all show this frame. <code>@paperboatlab/ui/reader</code> (<code>src/reader/</code>, <code>docs/reader.md</code>): <code>Reader</code>, <code>ReaderBar</code> and <code>ReaderLockup</code>, <code>ReaderContents</code>, <code>ReaderPage</code> and <code>PrevNext</code>, <code>OnThisPage</code>, and the pure half in <code>readerModel.ts</code>. The kit only draws it. Malachite builds the contents from the hub's toctree blocks and renders the notes. The frames below are the kit's own markup and <code>reader.css</code>, drawn from <code>demo/reader.html</code> by <code>scripts/reader-example.ts</code> (the note's styles stand in for Malachite's renderer).</p>
<style>/* paperboat-ui/src/reader/reader.css, with the kit's parts it stands on (the bar, panels, the file tree, the well, keys, tags) */
${css}
</style>
<div class="ds"><h3 class="sub">The frame <small class="mu">the default bar · Wiring a station</small></h3>
<div class="rdx">${shots.wide}</div>
<p class="tn">The bar: Malachite's mark and <b>Malachite reader</b> in Funnel Display ("reader" regular, muted), and the hub's name in a read-only well after Malachite's mark (a hub, as in every app's workspace well); then Search (Ctrl K) and the Contents key (Ctrl B). A hub that names itself in <code>.malachite/reader.toml</code> (<code>title</code>, <code>icon</code>) takes the lockup's place, its icon and title in Funnel Display, and the well goes. The contents, 272 px: Introduction (the start note, a Markdown note), the chapters by title with their carets, the page shown tinted, Other pages under a rule in muted ink, the page count in the head. The page in the bay: crumbs in mono with the <b>read only</b> tag, the note, previous and next as two cards, the path and "page 9 of 17" at its foot. On this page, 208 px: the heading being read in ink.</p>
<h3 class="sub">A narrow window (480 px) <small class="mu">the hub's own bar</small></h3>
<div class="rdx-narrow"><figure><figcaption>Folded</figcaption><div class="rdx">${shots.narrow}</div></figure><figure><figcaption>Contents over the page (Ctrl B)</figcaption><div class="rdx">${shots.over}</div></figure></div>
<p class="tn">The note keeps Malachite's 360 px (the kit's <code>usePanelFit</code>). When the contents don't fit beside it, they fold to their slim bar. A click on the slim bar, the Contents key or Ctrl B lays them over the page, and choosing a page there (or Esc, a click on the page, Ctrl B again) folds them again. On this page goes first. The bar fits as every app's does: the well folds first, then the keys show their icons.</p>
<h3 class="sub">An Other page <small class="mu">a note in no toctree</small></h3>
<div class="rdx">${shots.other}</div>
<p class="tn">An Other page has no previous or next, its crumbs are its own title, and its foot says "not in the contents". With <code>other_pages = "hidden"</code> the group is left out. Nothing here is a new colour, radius or shadow: the reader is the kit's frame, panels, file tree, well, keys and tags.</p>
<h3 class="sub">F1's docs panel <small class="mu">in an app · F1 on the lag block</small></h3>
<div class="rdx">${shots.docs}</div>
<p class="tn">An app whose docs are a Malachite hub ships the hub's site export and says where it is (<code>appDocs({ reader })</code>). F1 looks up the help id that has the focus in the export's <code>help.json</code> and opens <code>DocsPanel</code> at its page and heading: <code>simplicial.block.lag</code> opens "Wiring a station" at "The first-order lag". The panel is a side panel of the frame, 420 px wide. Its head says <b>Docs</b> and the guide's name, with Open in reader (a Paperboat window on the whole guide) and the hide key. In it is the export's page without the reader's bar (<code>?embed&amp;bare</code>): its crumbs, the read only tag and the note. Its foot says the note's path and "page 9 of 17", and follows a link followed inside. The Docs key in the bar (<code>DocsKey</code>, F1) shows and hides the panel. An id no note documents, or an app with no export, opens the page on paperboatlab.org, as before.</p>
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
