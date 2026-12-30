// Writes demo/results-section.html, the Results plot section of ui-example.html (§17, paperboat-ui#306): the kit's
// ResultsPlot drawn from demo/results.tsx in headless Chromium, as its own markup with the CSS rules that match it
// (plot.css and the kit parts it stands on), scoped to `.rpx` so the example page's own styles stay out. A plot draws
// on a canvas, which markup can't hold: each canvas is put in as two images, drawn in the light theme and the dark,
// and the example page's theme shows one. The design documents hub's brand.jl reads the file into ui-example.html;
// `--page` also puts it into this repo's copy.
//   node scripts/results-example.ts [--page]
import fs from "node:fs";
import path from "node:path";
import { openChromium } from "../test/browser.ts";

const ROOT = path.join(import.meta.dirname, "..");
const OUT = path.join(ROOT, "demo", "results-section.html");
process.chdir(ROOT);

// in the page: the rules that match an element under `sel` (pseudo-classes and pseudo-elements aside), each selector
// scoped to `.rpx`; @media and @container kept round theirs
const COLLECT = (sel: string) => `(() => {
  const root = document.querySelector(${JSON.stringify(sel)}), els = [root, ...root.querySelectorAll("*")];
  const split = (sel) => { const out = []; let d = 0, cur = ""; for (const c of sel) { if (c === "(") d++; if (c === ")") d--; if (c === "," && !d) { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out; };
  const strip = (s) => s.replace(/::?(hover|focus-visible|focus|active|before|after|placeholder)\\b/g, "");
  const hits = (sel) => { try { const s = strip(sel); return s.trim() && els.some((e) => e.matches(s)); } catch { return false; } };
  const page = (s) => /^(html|:root|body|\\*)/.test(s.trim());
  const scope = (sel) => split(sel).map((s) => s.trim()).filter((s) => !page(s)).map((s) => ".rpx " + s).join(", ");
  const walk = (list) => { const got = [];
    for (const r of list) {
      if (r instanceof CSSStyleRule) {
        if (split(r.selectorText).some(hits)) { const s = scope(r.selectorText); if (s) got.push(s + " { " + r.style.cssText + " }"); }
      } else if (r instanceof CSSMediaRule || r instanceof CSSContainerRule) {
        const inner = walk(r.cssRules);
        if (inner.length) got.push((r instanceof CSSMediaRule ? "@media " : "@container ") + r.conditionText + " { " + inner.join(" ") + " }");
      }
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

// in the page: an element's markup, each canvas in it a placeholder `<img data-rpx="i">` (its size as drawn), and
// what a floating part opened from it (the picker) holds, placed where it shows over the element
const MARKUP = (sel: string, float?: string) => `(() => {
  const el = document.querySelector(${JSON.stringify(sel)}), copy = el.cloneNode(true);
  const drawn = [...el.querySelectorAll("canvas")];
  copy.querySelectorAll("canvas").forEach((cc, i) => {
    const c = drawn[i];
    const img = document.createElement("img");
    img.setAttribute("data-rpx", String(i));
    const r = c.getBoundingClientRect();
    img.setAttribute("style", (c.getAttribute("style") ?? "") + ";display:block;width:" + r.width + "px;height:" + r.height + "px");
    img.alt = "";
    cc.replaceWith(img);
  });
  let over = "";
  const f = ${float ? `document.querySelector(${JSON.stringify(float)})` : "null"};
  if (f) {
    const a = el.getBoundingClientRect(), b = f.getBoundingClientRect(), fc = f.cloneNode(true);
    fc.style.left = (b.left - a.left) + "px"; fc.style.top = (b.top - a.top) + "px";
    fc.style.right = "auto"; fc.style.bottom = "auto";
    over = '<div class="rpx-over">' + fc.outerHTML + "</div>";
  }
  return copy.outerHTML + over;
})()`;
const CANVASES = (sel: string) =>
  `[...document.querySelector(${JSON.stringify(sel)}).querySelectorAll("canvas")].map((c) => c.toDataURL("image/webp", 1))`;

const page = await openChromium("results-example", { width: 1180, height: 1000 });
const url = await page.bundle("demo/results.tsx", { body: "margin:0" });
const cssFile = fs.readdirSync(page.dir).find((f) => f.endsWith(".css"))!;
const cssText = fs.readFileSync(path.join(page.dir, cssFile), "utf8");
const rules = new Set<string>();
const shots: Record<string, string> = {};
/** Each plot's size as drawn: its frame here is that size. */
const sizes: Record<string, [number, number]> = {};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function open(width: number) {
  await page.resize(width, 1000, 2);
  await page.navigate(url);
  await page.until("window.results?.ready && !!document.querySelector('#main-plot canvas')", 200, 100);
  // the stylesheet inline, so its rules can be read from a file:// page
  await page.ev(`(() => { const st = document.createElement("style"); st.textContent = ${JSON.stringify(cssText)};
    document.head.appendChild(st); document.querySelector("link[rel=stylesheet]").remove(); return true; })()`);
  await page.ev("document.fonts.ready.then(() => true)");
  await page.settle();
  await sleep(300);
}
const theme = async (t: "light" | "dark") => {
  await page.ev(`(document.documentElement.dataset.theme = ${JSON.stringify(t)}, true)`);
  await page.settle();
  await sleep(300);
};
/** A plot as it shows now: its markup, each canvas as two images (light, then dark), and its rules. */
async function draw(name: string, sel: string, float?: string) {
  for (const r of await page.ev<string[]>(COLLECT(sel))) rules.add(tidy(r));
  if (float) for (const r of await page.ev<string[]>(COLLECT(float))) rules.add(tidy(r));
  const html = await page.ev<string>(MARKUP(sel, float));
  sizes[name] = await page.ev<[number, number]>(
    `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.width, r.height]; })()`,
  );
  await theme("light");
  const light = await page.ev<string[]>(CANVASES(sel));
  await theme("dark");
  const dark = await page.ev<string[]>(CANVASES(sel));
  await theme("light");
  shots[name] = html.replace(/<img data-rpx="(\d+)" style="([^"]*)" alt="">/g, (_, i, style) => {
    const n = Number(i);
    return `<img class="rpx-l" src="${light[n]}" style="${style}" alt=""><img class="rpx-d" src="${dark[n]}" style="${style}" alt="">`;
  });
}
const click = (sel: string, text: string) =>
  page.ev(
    `([...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)}).click(), true)`,
  );
const key = async (sel: string, k: string) => {
  await page.ev(`(document.querySelector("${sel} .pb-results").focus(), true)`);
  await page.key(k);
  await sleep(150);
};

try {
  await open(1180);
  // compared, the cursors on
  await key("#main-plot", "c");
  await page.ev(`(document.querySelector("#main-plot .pb-results").blur(), true)`);
  await draw("wide", "#main-plot .pb-results");
  await key("#main-plot", "c");
  // linked x: an axis per unit, and a lane per unit in rpm with the view's cursors
  await draw("linkedA", "#linked-a .pb-results");
  await draw("linkedB", "#linked-b .pb-results");
  // the signal picker, searched
  await page.ev(`(document.querySelector("#main-plot .pb-plot-add").click(), true)`);
  await page.settle();
  await page.ev(`(document.querySelector(".pb-results-picker .well input").focus(), true)`);
  for (const ch of "motor") await page.key(ch);
  await sleep(200);
  await draw("picker", "#main-plot .pb-results", ".pop-float");
  await page.key("Escape");
  // x–y and fft
  await click("#linked-a .pb-plotbar [role=radio]", "X–Y");
  await sleep(300);
  await draw("xy", "#linked-a .pb-results");
  await click("#linked-a .pb-plotbar [role=radio]", "Frequency");
  await sleep(300);
  await draw("fft", "#linked-a .pb-results");
  // a narrow window: the bar and legend wrap
  await open(480);
  await draw("narrow", "#main-plot .pb-results");
} finally {
  await page.close();
}

/** A plot's frame, the size it was drawn at (its canvases are images, which can't reflow): in a narrower page it
 * scrolls sideways, as a wide figure does. */
const frame = (name: string) =>
  `<div class="rpx-scroll"><div class="rpx" style="width:${Math.round(sizes[name][0]) + 2}px;height:${Math.round(sizes[name][1]) + 2}px">${shots[name]}</div></div>`;

const css = [
  ".rpx { position: relative; border: 1px solid var(--line); border-radius: var(--radius-lg); overflow: hidden; background: var(--surface-panel); font: 13px var(--font-sans); color: var(--text); }",
  ".rpx *, .rpx *::before, .rpx *::after { box-sizing: border-box; }",
  "/* the example page's own section styles stay out of the frame */",
  ".rpx section { padding: 0; max-width: none; margin: 0; scroll-margin-top: 0; }",
  ".rpx-scroll { max-width: 100%; overflow-x: auto; padding: 0 0 12px; }",
  ".rpx-row { display: flex; flex-wrap: wrap; gap: 0 16px; }",
  "/* a canvas drawn in each theme: the page's theme shows one */",
  ".rpx img.rpx-d { display: none !important; }",
  ':root[data-theme="dark"] .rpx img.rpx-l { display: none !important; }',
  ':root[data-theme="dark"] .rpx img.rpx-d { display: block !important; }',
  "/* the picker, floating over the plot it was opened from */",
  ".rpx-over { position: absolute; inset: 0; z-index: 40; pointer-events: none; }",
  "div.rpx-over > .pop-float { position: absolute; }",
  ...rules,
].join("\n");

const section = `<section id="results-plot"><h2><span class="n">17</span>Results plot</h2>
<p class="d">A finished results file, plotted (stage 6 of the results format, paperboat#500; the approved mockup results-format-0adc). Simplicial's results view, a note's plot and the file browser's preview all show this plot. <code>@paperboatlab/ui/plot</code> (<code>src/plot/ResultsPlot.tsx</code> and <code>src/plot/resultsplot/</code>, <code>docs/using.md</code>): <code>ResultsPlot</code>, on the shared plot core (<code>src/plot/core/</code>: min and max per pixel, the pointer, the keys, linked x). The frames below are the kit's own markup and <code>plot.css</code>, drawn from <code>demo/results.html</code> by <code>scripts/results-example.ts</code>. The run is the mockup's motor step, written by the kit's <code>ResultsWriter</code>.</p>
<style>/* paperboat-ui/src/plot/plot.css, with the kit's parts it stands on (keys, the segmented control, menus, tags, the well) */
${css}
</style>
<div class="ds"><h3 class="sub">Compared <small class="mu">the run and the same run from Julix · the cursors on</small></h3>
${frame("wide")}
<p class="tn">Above the plot, a key for each signal (its name and unit; a unit with other choices opens them), Add signal (the picker) and Compare. Under it, Time, X–Y or Frequency; Move or Zoom (what a drag does), Fit, Measure and More (an axis or a lane per unit, the grid, the file's saved views, Save view, Export and Import). Each signal is drawn on its own time base: <code>motor.w</code> and <code>motor.i</code> on the solver's steps, <code>ctrl.u</code> every 10 ms and held as stairs. The load comes on at 1 s, an event, drawn as a dotted marker with its name. There is an axis per unit: the first on the left, the others on the right, each with its unit above it. Past three units, each unit gets a lane. Measure (C) puts two cursors on the plot and shows Δt and each signal's Δ. A signal's id, and <b>held</b> for stairs, stand in its key's tooltip. Under the plot, a chip for each file, the compared one dashed. The two runs' tables have the same hashes, so the chip says <b>bit-identical</b>. Δ Difference draws the compared file minus the first.</p>
<h3 class="sub">Linked x <small class="mu">an axis per unit · a lane per unit, in rpm</small></h3>
<div class="rpx-row">${frame("linkedA")}${frame("linkedB")}</div>
<p class="tn">Plots that share a <code>PlotLink</code> show the same time span: zoom or pan one and the other follows. The right one is the file's second saved view (<code>[[results.view]]</code>): its signals, its span, its cursors, and <code>motor.w</code> shown in rpm. Each unit has its own lane, as in the Scope. The wheel zooms, Z draws a box, a drag moves, A or Home fits the whole run, G turns the grid on and off.</p>
<h3 class="sub">The signal picker <small class="mu">a search for "motor"</small></h3>
${frame("picker")}
<p class="tn">The file's signals by their path, as a tree. The search matches name, id, path and unit, every word. A row shows the signal's name, id, unit and number of samples, and its box shows or hides it.</p>
<h3 class="sub">X–Y and Frequency</h3>
<div class="rpx-row">${frame("xy")}${frame("fft")}</div>
<p class="tn">X–Y draws each signal against its own file's first one. Frequency draws the spectrum of the span shown, in dB.</p>
<h3 class="sub">A narrow window (480 px)</h3>
${frame("narrow")}
<p class="tn">The bar and the legend wrap. A plot draws the least and the greatest value in each pixel, so a run of fifty million points zooms and pans as smoothly as this one. Nothing here is a new colour, radius or shadow: the series are the kit's <code>--series-1</code> to <code>--series-6</code>, and the bar is the kit's keys and segmented control.</p>
</div></section>
`;
fs.writeFileSync(OUT, section);
console.log(`${path.relative(ROOT, OUT)}: ${rules.size} rules, ${section.length} bytes`);

if (process.argv.includes("--page")) {
  const file = path.join(ROOT, "ui-example.html");
  const html = fs.readFileSync(file, "utf8");
  const end = "</div></section>\n";
  let a = html.indexOf('<section id="results-plot">');
  let b: number;
  if (a >= 0) b = html.indexOf(end, a) + end.length;
  else {
    // a new section: after the Reader's (§16)
    const r = html.indexOf('<section id="reader">');
    if (r < 0) throw new Error('ui-example.html has no <section id="reader">: rebuild it with brand.jl');
    a = b = html.indexOf(end, r) + end.length;
  }
  let next = html.slice(0, a) + section + html.slice(b);
  // its page in the nav, after the Reader's (brand.jl writes the same)
  if (!next.includes("data-page='results'"))
    next = next
      .replace(
        "<a href='#reader' data-page='reader'>Reader</a>",
        "<a href='#reader' data-page='reader'>Reader</a><a href='#results' data-page='results'>Results plot</a>",
      )
      .replace("reader:['reader']}", "reader:['reader'],results:['results-plot']}");
  if (!next.includes("results:['results-plot']"))
    throw new Error("ui-example.html: no Reader page to add Results after");
  fs.writeFileSync(file, next);
  console.log("ui-example.html: §17 written");
}
