import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, SHIFT, sleep } from "./browser.ts";

// The floating preview of another app's file, in Chromium on demo/preview.tsx: what it shows of each kind of file, how
// it follows the file list, what closes it and where the focus goes, that no key or screen change reaches the view
// behind, and that it sits inside the main view at 390, 820 and 1440 px, at 125 % and right to left. PREVIEW_SHOTS=<dir>
// saves screenshots. Skipped where no Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("file-preview", { width: 1440, height: 900 });
  url = await page.bundle("demo/preview.tsx");
});
after(() => page?.close());

const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
const has = (selector: string) => page.ev<boolean>(`!!${q(selector)}`);
const log = () => page.ev<string[]>("[...window.log]");
const text = (selector: string) => page.ev<string>(`${q(selector)}?.textContent ?? ""`);
/** What has the focus: a row's path, else its name or class. */
const focus = () =>
  page.ev<string>(
    `((a) => a.dataset.path ?? a.getAttribute("aria-label") ?? (a.textContent.slice(0, 40) || a.className))(document.activeElement)`,
  );
const center = (selector: string) =>
  page.ev<[number, number]>(
    `(() => { const r = ${q(selector)}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
const press = async (selector: string) => {
  await page.click(...(await center(selector)));
  await sleep(80);
};
const key = async (name: string, modifiers = 0) => {
  await page.key(name, modifiers);
  await sleep(80);
};
/** A press on the main view beside the window, near its end. */
const behind = async () => {
  await page.click(
    ...(await page.ev<[number, number]>(`[${q(".demo-canvas")}.getBoundingClientRect().right - 20, 400]`)),
  );
  await sleep(100);
};
const save = async (name: string) => page.save("PREVIEW_SHOTS", name, await page.shot());

/** A fresh page, the file list open (Simplicial) and the folders `open` unfolded. */
async function start(query = "", open: string[] = [], width = 1440) {
  await page.resize(width, 900);
  await page.navigate(url + query);
  await page.until('!!document.querySelector(".demo-files, .demo-tree")');
  await page.ev("document.fonts.ready.then(() => true)");
  if (await has(".demo-files")) await press(".demo-files");
  await page.until('!!document.querySelector("[data-path]")');
  for (const folder of open) await press(`[data-path="${folder}"]`);
}
const show = async (path: string) => {
  await press(`[data-path="${path}"]`);
  await page.until('!!document.querySelector(".pb-preview") && !document.querySelector(".pb-preview .pb-spinner")');
  await sleep(150);
};
const head = () =>
  page.ev<string[]>(
    `[...document.querySelectorAll(".pb-preview > .dialog-head > :is(h2, .pb-preview-kind, button)")].map((e) => e.getAttribute("aria-label") ?? e.textContent)`,
  );

test("another app's note shows in a window: its name, what it is, Open in its app, and close", options, async () => {
  await start("", ["notes"]);
  const canvas = await center(".demo-canvas");
  await show("notes/balance.md");
  assert.deepEqual(await head(), ["balance.md", "Note, read only", "Open in Malachite", "Close (Esc)"]);
  assert.equal(await page.ev(`${q(".pb-preview")}.getAttribute("role")`), "dialog");
  assert.equal(await page.ev(`${q(".pb-preview")}.getAttribute("aria-label")`), "balance.md, Note, read only");
  assert.equal(await text(".pb-preview-said"), "Preview: balance.md, Note, read only");
  assert.equal(await page.ev(`${q(".pb-preview .cm-content")}.getAttribute("aria-label")`), "balance.md, read only");
  assert.equal(await focus(), "notes/balance.md", "the list keeps the focus");
  assert.ok(await has(".hub-fly"), "and stays open");
  assert.ok((await text(".pb-preview .cm-content")).includes("The balance flow"));
  assert.equal(await has(".pb-preview .cm-lineWrapping"), true, "a note's lines wrap");
  assert.ok(await page.ev(`${q(".pb-preview .cm-content")}.querySelectorAll("span[class]").length > 0`), "coloured");
  assert.deepEqual(await center(".demo-canvas"), canvas, "nothing behind moves");
  assert.equal(await has(".dialog-scrim"), false, "nor is it dimmed");
  await save("note-light");
  const was = await text(".pb-preview .cm-content");
  await press(".pb-preview .cm-content");
  await key("x");
  assert.equal(await text(".pb-preview .cm-content"), was, "read only");
});

test("code keeps its lines, a picture is a picture, and what can't be shown says so", options, async () => {
  await start("?theme=dark", ["design", "model", "data"]);
  await show("design/lqr.jl");
  assert.deepEqual((await head()).slice(1, 3), ["Julia code, read only", "Open in Julix"]);
  assert.equal(await has(".pb-preview .cm-lineWrapping"), false);
  await save("code-dark");
  await show("design/step.svg");
  await page.until(`${q(".pb-preview img")}?.naturalWidth > 0`);
  assert.deepEqual(await head(), ["step.svg", "Picture, read only", "Close (Esc)"], "no app owns it: no Open in");
  await save("picture-dark");
  await show("model/Pendulum.fmu");
  assert.match(await text(".pb-preview-none"), /This type of file can't be shown here.*Articula can open it\./);
  assert.ok((await head()).includes("Open in Articula"), "Open in stays");
  assert.equal((await log()).filter((l) => l === "read model/Pendulum.fmu").length, 0, "not read at all");
  await save("cant-show-dark");
  await show("data/run.bin");
  assert.match(await text(".pb-preview-none"), /This type of file can't be shown here/);
  await show("data/sweep.csv");
  assert.match(await text(".pb-preview-none"), /This file is too big to show here/);
});

test("a flow is drawn", options, async () => {
  await start("?app=articula", ["flows"]);
  await show("flows/balance.psf");
  assert.deepEqual((await head()).slice(1, 3), ["Flow, read only", "Open in Simplicial"]);
  assert.equal(await page.ev('document.querySelectorAll(".pb-preview .fp-block").length'), 6);
  assert.ok(
    await page.ev(`((e) => e.scrollHeight - e.clientHeight)(${q(".pb-preview .fp-canvas")}) <= 0`),
    "no scrollbar for a flow that fits",
  );
  assert.equal(await focus(), "flows/balance.psf", "a side panel's tree keeps the focus too");
  await save("flow-light");
});

/** What a results file in the window says above its plot, and its states. */
const said = () =>
  page.ev<string[]>(
    `[...document.querySelectorAll(".pb-preview :is(.pb-results-facts, .pb-results-state)")].map((e) => e.textContent)`,
  );
const drawn = () => page.until('!!document.querySelector(".pb-preview .pb-results-figure canvas")');

test("a results file no other app takes is drawn in the window, under what it says of itself", options, async () => {
  await start("", ["runs"]);
  await show("runs/step.pbr");
  await drawn();
  assert.deepEqual(await head(), ["step.pbr", "Results, read only", "Close (Esc)"], "its own app's: no Open in");
  const [facts, state] = await said();
  assert.match(facts, /^Simplicial 0\.4\.1 · /, "who made it, and when");
  assert.equal(state, "guaranteed");
  assert.ok(await page.ev(`${q(".pb-preview .pb-results-figure")}.offsetHeight >= 240`), "the plot has room");
  const canvas = q(".pb-preview .pb-results-figure .pb-results-plot"); // the plot's own, inside the frame
  assert.equal(await page.ev(`getComputedStyle(${canvas}).borderTopWidth`), "0px", "one frame, not two");
  assert.ok(
    await page.ev(
      `${q(".pb-preview")}.getBoundingClientRect().bottom >= ${q(".pb-preview .pb-results-figure")}.getBoundingClientRect().bottom`,
    ),
    "and is inside",
  );
  assert.ok(!(await log()).some((l) => l.startsWith("here") || l.startsWith("read")), "read by the service alone");
  await save("results-light");
  // one the service can't read says why, and the arrows reach it
  await key("ArrowDown");
  await page.until(`${q(".pb-preview h2")}?.textContent === "torn.pbr"`);
  await page.until('!!document.querySelector(".pb-preview .pb-results-nudge")');
  assert.equal(
    await text(".pb-preview .pb-results-nudge"),
    "Can't show runs/torn.pbr: it isn't a results file, or it is damaged.",
  );
  await key("ArrowUp");
  await drawn();
});

test(
  "a press on a results file in the list asks which app wrote it once, its manifest read once",
  options,
  async () => {
    await start("", ["runs"]);
    const asked = async () => (await log()).filter((l) => l.startsWith("origin "));
    await show("runs/step.pbr");
    // with the window open, the press also gives the row the focus, which asks too
    await press('[data-path="runs/torn.pbr"]');
    await page.until(`${q(".pb-preview h2")}?.textContent === "torn.pbr"`);
    await press('[data-path="runs/step.pbr"]');
    await page.until(`${q(".pb-preview h2")}?.textContent === "step.pbr"`);
    assert.deepEqual(await asked(), ["origin runs/step.pbr", "origin runs/torn.pbr", "origin runs/step.pbr"]);
  },
);

test("another app's results file is drawn with Open in that app", options, async () => {
  await start("?app=articula&theme=dark", ["runs"]);
  await show("runs/step.pbr");
  await drawn();
  assert.deepEqual(await head(), ["step.pbr", "Results, read only", "Open in Simplicial", "Close (Esc)"]);
  await save("results-dark");
});

test("the arrows through the list swap what it shows; the app's own files are left alone", options, async () => {
  await start("", ["design", "flows"]);
  await show("design/lqr.jl");
  await key("ArrowDown");
  assert.equal(await focus(), "design/step.svg");
  await page.until(`${q(".pb-preview h2")}?.textContent === "step.svg"`);
  await key("ArrowDown");
  assert.equal(await focus(), "flows", "a folder");
  assert.equal(await text(".pb-preview h2"), "step.svg", "keeps what shows");
  await key("ArrowDown");
  assert.equal(await focus(), "flows/balance.psf", "Simplicial's own flow");
  assert.equal(await text(".pb-preview h2"), "step.svg");
  assert.ok(!(await log()).some((l) => l.startsWith("here")), "the arrows open nothing");
  await key("ArrowUp");
  await key("ArrowUp");
  await key("ArrowUp");
  await page.until(`${q(".pb-preview h2")}?.textContent === "lqr.jl"`);
  assert.ok(await has(".hub-fly"), "the list stayed open");
  // a press on it opens it here: the window closes, and the list with it, as before
  await press('[data-path="flows/balance.psf"]');
  assert.ok((await log()).includes("here flows/balance.psf"));
  assert.equal(await has(".pb-preview"), false);
  assert.equal(await has(".hub-fly"), false);
});

test("Esc closes the window first and the list second; the focus goes back", options, async () => {
  await start("", ["notes"]);
  await show("notes/balance.md");
  await key("Escape");
  assert.equal(await has(".pb-preview"), false);
  assert.ok(await has(".hub-fly"), "the list is still there");
  assert.equal(await focus(), "notes/balance.md");
  await key("Escape");
  assert.equal(await has(".hub-fly"), false);
  assert.equal(await focus(), "Show files");
});

test("Tab goes from the list into the window and back; no key there reaches the app", options, async () => {
  await start("", ["notes"]);
  await show("notes/balance.md");
  await page.ev("window.heard = []; addEventListener('keydown', (e) => window.heard.push(e.key)); true");
  await key("Tab");
  assert.equal(await focus(), "Open in Malachite");
  await key("k");
  await key("Delete");
  assert.deepEqual(await page.ev("window.heard"), []);
  await key("Tab");
  assert.equal(await focus(), "Close (Esc)");
  await key("Tab");
  assert.equal(await focus(), "balance.md, read only", "the text, to scroll it with the keys");
  await key("Tab");
  assert.equal(await focus(), "notes/balance.md", "round to the list");
  await key("Tab");
  await key("Tab", SHIFT);
  assert.equal(await focus(), "notes/balance.md");
  await key("Tab");
  await key("Tab");
  await key("Enter"); // the close key
  assert.equal(await has(".pb-preview"), false);
  assert.equal(await focus(), "notes/balance.md", "back where it was");
});

test("asked for from anywhere else, the window takes the focus and gives it back", options, async () => {
  await start();
  await press('.hub-fly [aria-label="Close (Esc)"]');
  await press(".demo-link");
  await page.until('!!document.querySelector(".pb-preview .cm-content")');
  assert.equal(await focus(), "balance.md, Note, read only");
  await key("Tab");
  assert.equal(await focus(), "Open in Malachite");
  await key("Escape");
  assert.equal(await has(".pb-preview"), false);
  assert.equal(await focus(), "About the flow");
});

test("after a press on the main view, a focus it left nowhere goes back to the tree", options, async () => {
  await start("?app=articula", ["notes"]);
  await show("notes/balance.md");
  await behind();
  assert.equal(await has(".pb-preview"), false);
  assert.equal(await focus(), "notes/balance.md");
});

test("a press on the bar, a side panel or the run notch leaves it; on the main view closes it", options, async () => {
  await start("", ["notes"]);
  await show("notes/balance.md");
  await press(".pb-preview > .dialog-head");
  assert.ok(await has(".pb-preview"));
  assert.ok(await has(".hub-fly"), "a press in the window is none outside the list");
  for (const where of [".demo-notch", ".demo-side", ".bar .demo-end .key"]) {
    await press(where);
    assert.ok(await has(".pb-preview"), where);
  }
  await behind();
  assert.equal(await has(".pb-preview"), false, "the main view");
});

test("Open in closes it, settles unsaved work and opens the file in its app", options, async () => {
  await start("", ["notes"]);
  await show("notes/balance.md");
  await page.ev("window.open = (u, n) => window.log.push('window ' + n); true");
  await press(".pb-preview .pb-open-in");
  await page.until('window.log.includes("window Malachite")');
  assert.equal(await has(".pb-preview"), false);
  assert.deepEqual(
    (await log()).filter((l) => !l.startsWith("read")),
    ["before", "openIn malachite notes/balance.md", "window Malachite"],
  );
});

test("straight to the app, and an app that isn't installed", options, async () => {
  await start("?setting=app", ["design"]);
  await page.ev("window.open = (u, n) => window.log.push('window ' + n); true");
  await press('[data-path="design/lqr.jl"]');
  await page.until('window.log.includes("window Julix")');
  assert.equal(await has(".pb-preview"), false);
  await start("?setting=app&missing=julix", ["design"]);
  await show("design/lqr.jl");
  assert.equal(
    await text(".pb-preview-words"),
    "Julix draws this once it is installed (paperboat app install julix); until then Simplicial shows its text.",
  );
  assert.ok(!(await head()).includes("Open in Julix"));
  assert.ok((await text(".pb-preview .cm-content")).includes("Balance gains"));
});

test("it sits in the main view: 390, 820 and 1440 px, 125 %, right to left", options, async () => {
  for (const [name, width, query] of [
    ["window-1440", 1440, ""],
    ["window-820", 820, ""],
    ["window-390", 390, ""],
    ["window-1440-125", 1440, "?scale=1.25"],
    ["window-1440-rtl-dark", 1440, "?dir=rtl&theme=dark"],
    ["window-390-rtl", 390, "?dir=rtl"],
  ] as const) {
    await start(query, ["notes"], width);
    await show("notes/balance.md");
    const at = await page.ev<Record<"win" | "bay" | "list", { l: number; r: number; t: number; b: number }>>(
      `Object.fromEntries([["win", ".pb-preview"], ["bay", ".demo-bay"], ["list", ".hub-fly"]].map(([k, s]) => {
        const r = document.querySelector(s).getBoundingClientRect(); return [k, { l: r.left, r: r.right, t: r.top, b: r.bottom }]; }))`,
    );
    const { win, bay, list } = at;
    const zoom = query.includes("scale") ? 1.25 : 1;
    const edge = 24 * zoom - 1;
    assert.ok(win.l - bay.l >= edge && bay.r - win.r >= edge, `${name}: 24 px from the sides`);
    assert.ok(win.t - bay.t >= edge && bay.b - win.b >= edge, `${name}: and from top and bottom`);
    assert.ok((win.r - win.l) / zoom <= 760.5 && (win.b - win.t) / zoom <= 640.5, name);
    if (width > 390) {
      const beside = query.includes("rtl") ? win.r <= list.l || win.l >= list.r : win.l >= list.r;
      assert.ok(beside, `${name}: beside the file list`);
    }
    const headFits = await page.ev<boolean>(
      `((h) => [...h.querySelectorAll("button")].every((b) => { const r = b.getBoundingClientRect(), o = h.getBoundingClientRect(); return r.left >= o.left - 1 && r.right <= o.right + 1; }))(${q(".pb-preview > .dialog-head")})`,
    );
    assert.ok(headFits, `${name}: the keys stay in the head`);
    await save(name);
  }
});

test("it moves with the room: the list closing gives it the whole view", options, async () => {
  await start("", ["notes"]);
  await show("notes/balance.md");
  const middle = async () => (await center(".pb-preview"))[0];
  const beside = await middle();
  await press('.hub-fly [aria-label="Close (Esc)"]');
  assert.equal(await has(".hub-fly"), false);
  assert.ok(await has(".pb-preview"), "the list's own key leaves the window");
  await page.until(`${q(".pb-preview")}.getBoundingClientRect().left < ${beside} - 400`);
  assert.ok(Math.abs((await middle()) - (await center(".demo-bay"))[0]) < 2, "in the centre of the view");
});

test(
  "a results file whose writer is told late never takes the place of what was picked after it",
  options,
  async () => {
    const said = async () => {
      await page.ev("window.said(), true");
      await sleep(300);
    };
    const shown = () => text(".pb-preview h2");
    await start("?hold", ["notes", "runs"]);
    await press('[data-path="runs/step.pbr"]');
    await show("notes/balance.md");
    await said();
    assert.equal(await shown(), "balance.md", "the note picked after it stays");
    // and after the window is closed, nothing shows again
    await press('[data-path="runs/step.pbr"]');
    await press('.pb-preview [aria-label="Close (Esc)"]');
    await said();
    assert.equal(await has(".pb-preview"), false, "closed stays closed");
    // another app's, with other apps' files opened straight away: that app doesn't open over the next pick
    await start("?hold&setting=app&wrote=articula", ["design", "runs"]);
    await page.ev("window.open = (u, n) => window.log.push('window ' + n); true");
    await press('[data-path="runs/step.pbr"]');
    await press('[data-path="design/lqr.jl"]');
    await page.until('window.log.includes("window Julix")');
    await said();
    assert.deepEqual(
      (await log()).filter((l) => l.startsWith("openIn")),
      ["openIn julix design/lqr.jl"],
    );
  },
);
