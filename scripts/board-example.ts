// Writes demo/board-section.html, the Board section of ui-example.html (§18, julix#224, the figure Board's stage 1):
// the kit's Board drawn from demo/board.tsx in headless Chromium, as its own markup with the CSS rules that match it
// (board.css and the kit parts it stands on), scoped to `.bdx` so the example page's own styles stay out. The rules keep
// their :hover and :focus-within, so a card's × shows on hover in the example as it does in an app. The design
// documents hub's brand.jl reads the file into ui-example.html; `--page` also puts it into this repo's copy.
//   node scripts/board-example.ts [--page]
import fs from "node:fs";
import path from "node:path";
import { openChromium } from "../test/browser.ts";

const ROOT = path.join(import.meta.dirname, "..");
const OUT = path.join(ROOT, "demo", "board-section.html");
process.chdir(ROOT);

// in the page: the rules that match an element under `sel` (pseudo-classes and pseudo-elements aside), each selector
// scoped to `.bdx`; @media, @container and the @keyframes they name kept
const COLLECT = (sel: string) => `(() => {
  const root = document.querySelector(${JSON.stringify(sel)}), els = [root, ...root.querySelectorAll("*")];
  const split = (sel) => { const out = []; let d = 0, cur = ""; for (const c of sel) { if (c === "(") d++; if (c === ")") d--; if (c === "," && !d) { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out; };
  const strip = (s) => s.replace(/::?(hover|focus-visible|focus-within|focus|active|before|after|placeholder)\\b/g, "");
  const hits = (sel) => { try { const s = strip(sel); return s.trim() && els.some((e) => e.matches(s)); } catch { return false; } };
  const page = (s) => /^(html|:root|body|\\*)/.test(s.trim());
  const scope = (sel) => split(sel).map((s) => s.trim()).filter((s) => !page(s)).map((s) => ".bdx " + s).join(", ");
  const walk = (list) => { const got = [];
    for (const r of list) {
      if (r instanceof CSSStyleRule) {
        if (split(r.selectorText).some(hits)) { const s = scope(r.selectorText); if (s) got.push(s + " { " + r.style.cssText + " }"); }
      } else if (r instanceof CSSMediaRule || r instanceof CSSContainerRule) {
        const inner = walk(r.cssRules);
        if (inner.length) got.push((r instanceof CSSMediaRule ? "@media " : "@container ") + r.conditionText + " { " + inner.join(" ") + " }");
      } else if (r instanceof CSSKeyframesRule && r.name.startsWith("board-")) got.push(r.cssText);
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

// in the page: an element's markup, ids and tab stops taken out (the example page holds several copies); `shown`, a
// card whose keys show as on hover
const MARKUP = (sel: string, shown?: string) => `(() => {
  const copy = document.querySelector(${JSON.stringify(sel)}).cloneNode(true);
  for (const e of copy.querySelectorAll("[id]")) e.removeAttribute("id");
  for (const e of copy.querySelectorAll("[tabindex], button, input")) e.setAttribute("tabindex", "-1");
  const keys = ${shown ? `copy.querySelector('.board-cell[data-card="${shown}"] > .board-cell-keys')` : "null"};
  if (keys) keys.style.opacity = "1";
  return copy.outerHTML;
})()`;

const page = await openChromium("board-example", { width: 1180, height: 2400 });
const url = await page.bundle("demo/board.tsx", { body: "margin:0" });
const cssFile = fs.readdirSync(page.dir).find((f) => f.endsWith(".css"));
if (!cssFile) throw new Error("the bundle has no stylesheet");
const cssText = fs.readFileSync(path.join(page.dir, cssFile), "utf8");
const rules = new Set<string>();
const shots: Record<string, { html: string; w: number; h: number }> = {};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function open(width: number) {
  await page.resize(width, 2400, 2);
  await page.navigate(`${url}?app=simplicial`);
  await page.until("window.board?.ready && !!window.board.figures", 200, 100);
  // the stylesheet inline, so its rules can be read from a file:// page
  await page.ev(`(() => { const st = document.createElement("style"); st.textContent = ${JSON.stringify(cssText)};
    document.head.appendChild(st); document.querySelector("link[rel=stylesheet]").remove(); return true; })()`);
  await page.ev("document.fonts.ready.then(() => true)");
  await page.settle();
  await sleep(200);
}
/** A part as it shows now: its markup, its size and its rules. */
async function draw(name: string, sel: string, shown?: string) {
  await page.settle();
  for (const r of await page.ev<string[]>(COLLECT(sel))) rules.add(tidy(r));
  const html = await page.ev<string>(MARKUP(sel, shown));
  const [w, h] = await page.ev<[number, number]>(
    `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.width, r.height]; })()`,
  );
  shots[name] = { html, w, h };
}
/** A row of the Workspace held over a cell of the Board: the drop target lit, the drag not ended. */
const hold = (id: string, fx: number, fy: number) =>
  page.ev(`(async () => {
    const src = document.querySelector('#figures [data-source="${id}"]'), dt = new DataTransfer();
    const to = document.querySelector("#figures .board-grid"), r = to.getBoundingClientRect();
    const at = { clientX: r.left + r.width * ${fx}, clientY: r.top + r.height * ${fy} };
    const fire = (t, type, p = {}) => t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ...p }));
    fire(src, "dragstart");
    await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    fire(to, "dragenter", at); fire(to, "dragover", at);
    await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    return true;
  })()`);

try {
  await open(1180);
  await draw("instruments", "#instruments .panel");
  await draw("figures", "#figures .demo-figures", "θ(t)");
  await draw("empty", "#empty .panel");
  await page.ev("(window.board.instruments.setArrange(true), window.board.figures.setArrange(true), true)");
  await draw("instrumentsArrange", "#instruments .panel");
  await draw("figuresArrange", "#figures .demo-figures");
  await open(1180);
  await hold("ω", 0.75, 0.45);
  await draw("drop", "#figures .demo-figures");
  await open(480);
  await draw("narrow", "#instruments .panel");
} finally {
  await page.close();
}

/** A part's frame, at the width it was drawn: in a narrower page it scrolls sideways. */
const frame = (name: string) =>
  `<div class="bdx-scroll"><div class="bdx" style="width:${Math.round(shots[name].w)}px;height:${Math.round(shots[name].h)}px">${shots[name].html}</div></div>`;

const css = [
  ".bdx { position: relative; font: 13px var(--font-sans); color: var(--text); }",
  ".bdx *, .bdx *::before, .bdx *::after { box-sizing: border-box; }",
  "/* the example page's own section styles stay out of the frame */",
  ".bdx section { padding: 0; max-width: none; margin: 0; scroll-margin-top: 0; }",
  ".bdx > .panel, .bdx > .demo-figures, .bdx > .demo-figures > .panel { height: 100%; }",
  ".bdx-scroll { max-width: 100%; overflow-x: auto; padding: 0 0 12px; }",
  ...rules,
].join("\n");

const section = `<section id="board"><h2><span class="n">18</span>Board</h2>
<p class="d">A grid of cards an app fills and the user arranges: Simplicial's instruments, Julix's figures and variables (the figure Board, julix#224; the round 5 mockup julix-figure-board-5c99). <code>@paperboatlab/ui/board</code> (<code>src/board/</code>): <code>Board</code>, <code>ArrangeKey</code>, <code>BoardTabs</code>, <code>BoardSwitch</code>, and the layout as data (<code>layout.ts</code>: a <code>BoardLayout</code> in, the next one out through <code>onLayout</code>). The frames below are the kit's own markup and <code>board.css</code>, drawn from <code>demo/board.html</code> by <code>scripts/board-example.ts</code>.</p>
<style>/* paperboat-ui/src/board/board.css, with the kit's parts it stands on (the panel, keys, the segmented control, tabs) */
${css}
</style>
<div class="ds"><h3 class="sub">As Simplicial has it <small class="mu">instruments, a label, a section and a rule</small></h3>
${frame("instruments")}
<p class="tn">The app gives the cards and a face for each. Their sizes are S, M, L and XL (1×1, 2×1, 2×2, 3×3), or any span a corner was dragged to. The grid's columns follow the width: 6 down to 2. A layout places what it names and puts the rest in order. A label's text reads live values: <code>{position:.2f}</code>. Removal, the drop target and drag-aware tabs are off unless an app turns them on, so this Board works as Simplicial's does today.</p>
<h3 class="sub">Arrange <small class="mu">the sizes, the corner, sections, labels, rules and tabs</small></h3>
${frame("instrumentsArrange")}
<p class="tn">Arrange shows every cell. A card or decoration can be dragged to a cell, or focused and moved with the arrow keys, and the cards in its way move aside. The sizes are on each card, and a resizable card has a corner to drag. Section, Label and the two rules add decorations. + Tab adds a tab, and Reset layout goes back to the order the cards came in.</p>
<h3 class="sub">As Julix has it <small class="mu">removable cards, Boards as tabs · a card's keys on hover</small></h3>
${frame("figures")}
<p class="tn">With <code>removable</code> on, a card's own keys and its × show on hover or focus (as θ(t)'s do here), and Delete removes the focused card. The card fades out on <code>--motion</code> (150 ms), the cards after it glide into place on <code>--glide</code> (300 ms, <code>--ease</code>), and the focus moves to the next card. The app gets the card back (<code>onRemove</code>), with the layout from before, so its note can offer Undo.</p>
${frame("figuresArrange")}
<p class="tn">In Arrange, the × sits beside the sizes.</p>
<h3 class="sub">A drop target <small class="mu">ω held over the Board</small></h3>
${frame("drop")}
<p class="tn">With <code>drop</code> set, a drag from elsewhere (a row of the Workspace, a figure's card) lights the cells the card will take under the pointer. On release, the app gets that cell and the open tab. The drag's data stays hidden until the drop, so <code>accepts</code> reads only its types. When a drag passes over a Board's tab, <code>BoardTabs</code> switches to it, so a card can go to a Board that isn't showing. A card that has just landed settles from 96% on <code>--glide</code>, with the selection ring fading out round it. <code>BoardSwitch</code> cross-fades between an app's work and its Board on <code>--glide</code>; the view that leaves goes to 98.5% and is inert. Under reduced motion, every one of these takes 0 ms.</p>
<h3 class="sub">Empty, and a narrow window (480 px)</h3>
${frame("empty")}
<div class="bdx-row">${frame("narrow")}</div>
<p class="tn">At 480 px, the grid has fewer columns and the cards wrap. Nothing here is a new colour, radius, shadow or time: the Board uses the kit's surfaces, <code>--accent-select</code> for the lit cells and the corner, and the motion tokens.</p>
</div></section>
`;
fs.writeFileSync(OUT, section);
console.log(`${path.relative(ROOT, OUT)}: ${rules.size} rules, ${section.length} bytes`);

if (process.argv.includes("--page")) {
  const file = path.join(ROOT, "ui-example.html");
  const html = fs.readFileSync(file, "utf8");
  const end = "</div></section>\n";
  let a = html.indexOf('<section id="board">');
  let b: number;
  if (a >= 0) b = html.indexOf(end, a) + end.length;
  else {
    // a new section: after the Results plot's (§17)
    const r = html.indexOf('<section id="results-plot">');
    if (r < 0) throw new Error('ui-example.html has no <section id="results-plot">: rebuild it with brand.jl');
    a = b = html.indexOf(end, r) + end.length;
  }
  let next = html.slice(0, a) + section + html.slice(b);
  // its page in the nav, after the Results plot's (brand.jl writes the same)
  if (!next.includes("data-page='board'"))
    next = next
      .replace(
        "<a href='#results' data-page='results'>Results plot</a>",
        "<a href='#results' data-page='results'>Results plot</a><a href='#board' data-page='board'>Board</a>",
      )
      .replace("results:['results-plot']}", "results:['results-plot'],board:['board']}");
  if (!next.includes("board:['board']")) throw new Error("ui-example.html: no Results plot page to add Board after");
  fs.writeFileSync(file, next);
  console.log("ui-example.html: §18 written");
}
