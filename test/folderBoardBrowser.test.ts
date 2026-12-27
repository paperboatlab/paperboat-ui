import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, MOD, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// A folder's Boards in Chromium (demo/folderBoards.tsx, moved from Julix's boardDrag, boardKeep, boardPins and
// boardMore tests, paperboat-ui#378), in an app of figures (a card follows its script's newest run; pinned, it keeps
// one) and in an app of runs (a card keeps the runs it was dropped with; unpinned, it follows the model's newest):
// - a drag out of the panel: never inside it; past its edge the Board, the cells lit; let go, back with a note (Show,
//   Undo); a Board's tab, New board, Esc, the strip, a drop elsewhere;
// - a card pinned, unpinned, split, removed, a Board renamed, removed and brought back;
// - every change kept: made again when another page was first, sent again after the server was away, said while it
//   can't be written; a Board that went, a file that is none; a person who may only look; another folder.
// The files are the texts of demo/boardServer.ts, read and written by the page. FOLDER_BOARD_SHOTS=<dir> saves pictures.

// a headless Chromium has no mouse, so it says `hover: none`: these switches give it one
const MOUSE = "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4";
let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("folder-board", { width: 1280, height: 800, args: [MOUSE] });
  // a window in front: the focus's own events come
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  url = await page.bundle("demo/folderBoards.tsx");
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const until = async (expression: string, why: string) =>
  assert.ok(await page.until(expression, 100, 50), `${why}: ${expression}`);
const open = async (app: "figures" | "runs", more = "") => {
  await page.navigate("about:blank");
  await page.navigate(`${url}?app=${app}${more}`);
  await until("!!document.body.dataset.ready && window.demo.boards.loaded", "the Boards read");
  await ev("document.fonts.ready.then(() => true)");
  // a drag as the page sees it: one DataTransfer from dragstart to drop, at the points the pointer is
  await ev(`(() => {
    const frames = () => new Promise((d) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(d)), 5));
    let src, dt;
    const fire = (el, type, x, y) => {
      const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y });
      (el ?? document.body).dispatchEvent(e);
      return e.defaultPrevented;
    };
    const at = (x, y) => document.elementFromPoint(x, y);
    window.dnd = {
      async start(el) { src = el; dt = new DataTransfer(); fire(src, "dragstart", 1, 1); await frames(); },
      async over(x, y) { fire(at(x, y), "dragenter", x, y); const ok = fire(at(x, y), "dragover", x, y); await frames(); return ok; },
      async drop(x, y) { await this.over(x, y); const ok = fire(at(x, y), "drop", x, y); fire(src, "dragend", x, y); await frames(); return ok; },
      async end() { fire(src, "dragend", 1, 1); await frames(); },
    };
  })()`);
};

const BOARD = ".board-layer-board";
const text = (selector: string) => ev<string>(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ""`);
const centre = (element: string, fx = 0.5, fy = 0.5) =>
  ev<[number, number]>(
    `(() => { const r = (${element}).getBoundingClientRect(); return [r.x + r.width * ${fx}, r.y + r.height * ${fy}]; })()`,
  );
const onBoard = () => ev<boolean>("window.demo.boards.on");
const file = (name: string) => ev<string>(`window.demo.server.files()[${JSON.stringify(name)}] ?? ""`);
const files = () => ev<string[]>("Object.keys(window.demo.server.files()).sort()");
const pins = () => ev<string[]>("[...window.demo.server.pins.keys()].sort()");
const cards = () =>
  ev<string[]>(`[...document.querySelectorAll("${BOARD} .board-cell figcaption b")].map((e) => e.innerText)`);
const cardOn = (name: string) =>
  `[...document.querySelectorAll("${BOARD} .board-cell")].find((c) => c.querySelector("figcaption b").innerText === ${JSON.stringify(name)})`;
const tab = (name: string) =>
  `[...document.querySelectorAll("${BOARD} [role=tab]")].find((t) => t.innerText.includes(${JSON.stringify(name)}))`;
const selected = async () => (await text(`${BOARD} [role=tab][aria-selected=true]`)).split("\n")[0].trim();
const note = (words: string) =>
  `[...document.querySelectorAll(".toast")].find((t) => t.innerText.includes(${JSON.stringify(words)}))`;
const press = (within: string, label: string) =>
  ev(`[...(${within}).querySelectorAll("button, [role=menuitem]")]
    .find((b) => (b.getAttribute("aria-label") ?? b.innerText).startsWith(${JSON.stringify(label)})).click()`);
/** The middle of cell (col, row) of the Board shown. */
const cell = (col: number, row: number) =>
  ev<[number, number]>(`(() => {
    const g = document.querySelector("${BOARD} .board-grid"), r = g.getBoundingClientRect(), s = getComputedStyle(g);
    const col = parseFloat(s.gridTemplateColumns.split(" ")[0]);
    return [r.x + parseFloat(s.paddingLeft) + ${col} * (col + 12) + col / 2, r.y + parseFloat(s.paddingTop) + ${row} * 128 + 58];
  })()`);
const start = (source: string) => ev(`window.dnd.start(${source})`);
const over = ([x, y]: [number, number]) => ev<boolean>(`window.dnd.over(${x}, ${y})`);
const drop = async ([x, y]: [number, number]) => {
  const taken = await ev<boolean>(`window.dnd.drop(${x}, ${y})`);
  await page.settle();
  return taken;
};
/** A card or row of the panel dragged past its edge: the Board shows. */
const out = async (source: string) => {
  await start(source);
  await over([300, 500]);
  await page.settle();
  assert.equal(await onBoard(), true, "past the panel's edge, the Board shows");
};
const FIGURE = `document.querySelector(".pb-picture-card-face")`;
const VARIABLE = `document.querySelector(".demo-row")`;
const run = (n: number) =>
  `[...document.querySelectorAll(".pb-picture-card-face")].find((e) => e.innerText.includes("Run ${n}"))`;
const toBoard = async () => {
  await ev("window.demo.boards.open()");
  await page.settle();
};
const menu = async (key: string, item: string) => {
  await press(`document.querySelector("${BOARD}")`, key);
  await until(`!!document.querySelector("[role=menu]")`, "the menu");
  await press(`document.querySelector("[role=menu]")`, item);
  await sleep(30);
};
/** How often card `id` has begun to land, in `window.landings`: by the animation's own event, which none slips past. */
const countLandings = (id: string) =>
  ev(`(() => { window.landings = 0; document.addEventListener("animationstart", (e) => {
    if (e.animationName === "board-land" && e.target.dataset.card === "${id}") window.landings++; }); })()`);
/** Card `id` whole inside the Board's view. */
const inView = (id: string) => `(() => {
  const g = document.querySelector("${BOARD} .board-grid").getBoundingClientRect();
  const c = document.querySelector('${BOARD} [data-card="${id}"]')?.getBoundingClientRect();
  return !!c && c.top >= g.top && c.bottom <= g.bottom;
})()`;
const shot = async (name: string) => page.save("FOLDER_BOARD_SHOTS", name, await page.shot());

test(
  "a drag: nothing inside the panel; past its edge the Board, the cells lit; let go, back with a note",
  options,
  async () => {
    await open("figures");
    const before = await file("compare-damping");
    await start(FIGURE);
    await over([1100, 450]);
    assert.equal(await onBoard(), false, "inside the panel, nothing changes");
    await drop([1100, 450]);
    assert.equal(await file("compare-damping"), before);

    await out(FIGURE);
    assert.equal(await selected(), "Compare damping", "the first Board, as none was used");
    assert.match(await text(`${BOARD} [role=tablist]`), /Compare damping[\s\S]*Energy[\s\S]*New board/);
    assert.match(await text(".board-cancel"), /Release here, or press Esc, to cancel and go back to pendulum\.jl/);
    await over(await cell(3, 0));
    const lit = await ev<number>(`document.querySelector(".board-drop.lit").getBoundingClientRect().width`);
    const [one, two] = [await cell(0, 0), await cell(1, 0)];
    assert.ok(Math.abs(lit - 2 * (two[0] - one[0]) + 12) < 1, "a figure takes two cells across (L)");
    await shot("drag");
    await drop(await cell(3, 0));
    assert.equal(await onBoard(), false, "back to the script");
    await until(`(window.demo.server.files()["compare-damping"].match(/kind = "figure"/g) ?? []).length === 2`, "kept");
    assert.match(await file("compare-damping"), /id = "c4"\nkind = "figure"\nfigure = 1\nsize = "L"\nat = \[3, 0\]/);
    assert.match(await ev<string>(`${note("Figure 1 added to Compare damping")}.innerText`), /live/);
    assert.equal(await ev(`${note("added to")}.innerText.includes("Learn more")`), false);

    // Show goes to it, and it settles in its place
    await countLandings("c4");
    await press(note("added to"), "Show");
    await until(`window.landings > 0 && window.demo.boards.on && ${inView("c4")}`, "Show: on the screen, and it lands");
    await ev("window.demo.boards.close()");
    await page.settle();

    // what the app says is there already isn't added again
    await out(VARIABLE);
    await drop(await cell(3, 0));
    await until(`!!${note("damping is on Compare damping already")}`, "said");
    assert.equal(await ev("document.querySelectorAll('.toast').length"), 1, "one note, the newest");
  },
);

test(
  "Show goes to the card on a Board longer than the window, also while the drop's own landing goes on",
  options,
  async () => {
    await open("figures");
    const cards = Array.from(
      { length: 18 },
      (_, i) => `\n[[card]]\nid = "c${i + 1}"\nkind = "figure"\nfigure = 1\nsize = "L"\n`,
    );
    await ev(`window.demo.server.edit("energy", ${JSON.stringify(`name = "Energy"\ncolumns = 6\n${cards.join("")}`)})`);
    await until(`window.demo.boards.list.find((b) => b.file === "energy").board.cards.length === 18`, "a long Board");
    await countLandings("c19");
    await out(FIGURE);
    await over(await centre(tab("Energy")));
    const [x, y] = await centre(tab("Energy"));
    // let go on its tab, so the card comes last; Show as soon as the card lands, out of sight
    await ev(`(async () => {
    await window.dnd.drop(${x}, ${y});
    for (;;) {
      const show = [...(${note("added to Energy")}?.querySelectorAll("button") ?? [])].find((b) => b.innerText === "Show");
      if (show && window.landings) return show.click();
      await new Promise(requestAnimationFrame);
    }
  })()`);
    await until("window.landings === 2 && window.demo.boards.on", "it lands again, now to be seen");
    await page.settle();
    assert.equal(await ev(inView("c19")), true, "the last card is on the screen");
  },
);

test(
  "Boards by their tabs, New board kept only on a drop; the Undo of the drop that made it takes it away",
  options,
  async () => {
    await open("figures");
    await out(FIGURE);
    await over(await centre(tab("Energy")));
    assert.equal(await selected(), "Energy", "passing over a tab shows its Board");
    await drop(await centre(tab("Energy")));
    await until(`window.demo.server.files().energy.includes('kind = "figure"')`, "kept there");
    assert.doesNotMatch(await file("energy"), /at = /, "let go on a tab: the automatic order");

    await out(FIGURE);
    assert.equal(await selected(), "Energy", "the Board used last shows first");
    await over(await centre(tab("New board")));
    assert.equal(await selected(), "Board 3");
    assert.match(
      await text(".board-empty"),
      /Nothing on this Board yet\.\nIts cards are kept in the folder, in \.julix\/boards\/board-3\.toml\./,
    );
    await page.key("Escape");
    await page.settle();
    assert.equal(await onBoard(), false, "Esc: back");
    assert.deepEqual(await files(), ["compare-damping", "energy"], "not kept");

    await out(FIGURE);
    await over(await centre(tab("New board")));
    await drop(await centre(`document.querySelector(".board-empty")`));
    await until(`!!window.demo.server.files()["board-3"]`, "kept with what was dropped");
    await press(note("Figure 1 added to Board 3"), "Undo");
    await until(`!window.demo.server.files()["board-3"]`, "its only card gone, so is the Board");
  },
);

test(
  "let go on the strip, or on anything but the Board: nothing is added, and no text takes the drop",
  options,
  async () => {
    await open("figures");
    const before = await file("compare-damping");
    await out(FIGURE);
    await over(await centre(`document.querySelector(".board-cancel")`));
    assert.equal(await ev(`document.querySelector(".board-cancel").classList.contains("over")`), true);
    await drop(await centre(`document.querySelector(".board-cancel")`));
    assert.equal(await onBoard(), false);
    // Esc, then let go over the script: an editor there must not hear of it
    await ev(`window.typed = 0; document.querySelector(".demo-text").addEventListener("drop", () => window.typed++)`);
    await out(FIGURE);
    await page.key("Escape");
    await page.settle();
    await drop(await centre(`document.querySelector(".demo-text")`));
    assert.equal(await ev("window.typed"), 0);
    assert.equal(await file("compare-damping"), before);
    assert.equal(await ev("document.querySelectorAll('.toast').length"), 0);
  },
);

test(
  "figures: a pin keeps the run shown while the script runs again; split carries it; each with its Undo",
  options,
  async () => {
    await open("figures");
    await toBoard();
    const figure = `${cardOn("Figure 1")}.innerText`;
    assert.match(await ev(figure), /14:02/);
    await press(cardOn("Figure 1"), "Pin Figure 1: keep this run when the script runs again");
    await until(`window.demo.server.pins.has("compare-damping/c1")`, "its copy kept");
    await until(`window.demo.server.files()["compare-damping"].includes('pinned = "14:02"')`, "and said in the file");
    await ev("window.demo.run()");
    await until(`${cardOn("damping")}.innerText.includes("14:09")`, "a live card follows");
    assert.match(await ev(figure), /14:02/, "a pinned one stays");
    await shot("figures");

    await menu("More on Figure 1", "Split into separate plots");
    assert.deepEqual((await cards()).slice(0, 2), ["Figure 1 · plot 1", "Figure 1 · plot 2"]);
    await until(`window.demo.server.files()["compare-damping"].includes('kind = "plot"')`, "kept");
    assert.deepEqual(await pins(), ["compare-damping/c4", "compare-damping/c5"], "each part keeps the run");
    assert.match(await ev(`${cardOn("Figure 1 · plot 2")}.innerText`), /14:02/);
    await press(note("Figure 1 split into 2 plots"), "Undo");
    await until(`window.demo.server.pins.has("compare-damping/c1") && window.demo.server.pins.size === 1`, "one again");
    assert.deepEqual(await cards(), ["Figure 1", "damping", "mass"]);

    await press(cardOn("Figure 1"), "Pinned to the run of 14:02: unpin Figure 1 to follow the script again");
    await until(`${figure}.includes("14:09")`, "unpinned: the newest");
    await until("window.demo.server.pins.size === 0", "its copy gone");
    assert.doesNotMatch(await file("compare-damping"), /pinned/);
    assert.equal(await ev(`${cardOn("mass")}.querySelector(".board-pin").disabled`), true, "nothing there to pin");
  },
);

test(
  "runs: a card keeps the runs it was dropped with, their copy beside the Board; unpinned, the newest",
  options,
  async () => {
    await open("runs");
    // two picked, one of them dragged: both
    await ev(`document.querySelectorAll(".pb-picture-card input").forEach((i, n) => n < 2 && i.click())`);
    await out(run(3));
    await drop(await cell(0, 2));
    await until(`!!${note("Runs 2, 3 added to Compare inertia")}`, "said");
    assert.match(await ev<string>(`${note("added to")}.innerText`), /pinned/);
    await until(`window.demo.server.pins.has("compare-inertia/c3")`, "its copy kept");
    assert.match(
      await file("compare-inertia"),
      /id = "c3"\nmodel = "Drive"\nsize = "L"\nat = \[0, 2\]\npinned = "2,3"/,
    );
    assert.deepEqual(await ev("window.demo.server.calls"), ["put compare-inertia", "keep compare-inertia/c3"]);
    await toBoard();
    assert.equal(await ev(`document.querySelectorAll(".pb-board-gone").length`), 0);
    assert.equal(await ev(`${cardOn("Runs 2, 3")}.querySelectorAll("polyline").length`), 2);
    await shot("runs");

    // the model runs again: only the card without a pin follows
    await ev("window.demo.run()");
    await until(`${cardOn("Newest run")}.innerText.includes("Run 4")`, "the newest");
    assert.equal(await ev(`${cardOn("Runs 2, 3")}.querySelector("figcaption svg").getBoundingClientRect().width`), 16);
    assert.match(await ev(`${cardOn("Runs 2, 3")}.innerText`), /Runs 2, 3\nDrive\nRuns 2, 3/);
    await press(cardOn("Runs 2, 3"), "Pinned to Runs 2, 3: unpin it to follow the newest run of Drive");
    await until(`window.demo.server.files()["compare-inertia"].match(/pinned/g).length === 1`, "unpinned");
    assert.equal((await cards()).filter((c) => c.startsWith("Newest run")).length, 2);
    // the Undo of a drop takes its card and its copy
    await ev("window.demo.boards.close()");
    await page.settle();
    await out(run(1));
    await drop(await cell(4, 2));
    await until(`window.demo.server.pins.has("compare-inertia/c4")`, "kept");
    await press(note("Run 1 added to"), "Undo");
    await until(`!window.demo.server.pins.has("compare-inertia/c4")`, "its copy gone");
    assert.doesNotMatch(await file("compare-inertia"), /c4/);
  },
);

test("runs that are on the Board already aren't added again, and are said as several", options, async () => {
  await open("runs");
  // the two older runs, one of them dragged: the Board has a card of both
  await ev(`document.querySelectorAll(".pb-picture-card input").forEach((i, n) => n > 0 && i.click())`);
  await out(run(1));
  await drop(await cell(4, 2));
  await until(`!!${note("Runs 1, 2 are on Compare inertia already")}`, "said");
  assert.deepEqual(await ev("window.demo.server.calls"), []);
});

test(
  "a card removed comes back by its note or Ctrl Z, where it was, its copy too, also after the Board's rename",
  options,
  async () => {
    await open("runs");
    await toBoard();
    const first = await file("compare-inertia");
    await ev(`${cardOn("Runs 1, 2")}.focus()`);
    await page.key("Delete");
    await until(`!!${note("Runs 1, 2 removed from Compare inertia")}`, "said");
    await until("window.demo.server.pins.size === 0", "its copy gone");
    await press(cardOn("Newest run"), "Remove Newest run");
    await until(`document.querySelectorAll(".board-cell").length === 0`, "both gone");
    assert.equal(await ev("!!window.demo.boards.undo"), true);
    await menu("More on this Board", "Rename…");
    await ev(`document.execCommand("insertText", false, "Inertia, again")`);
    await page.key("Enter");
    await until(`!!window.demo.server.files()["inertia-again"]`, "renamed, its file too");
    assert.equal(await file("compare-inertia"), "");
    // away from a field Ctrl Z is the Board's: the last one first
    await ev(`document.querySelector(".board-view").focus()`);
    await page.key("z", MOD);
    await until(`window.demo.server.files()["inertia-again"].includes('id = "c2"')`, "the last one back");
    await press(note("Runs 1, 2 removed from"), "Undo");
    await until(`window.demo.server.pins.has("inertia-again/c1")`, "the first one back, with its copy");
    assert.equal(await file("inertia-again"), first.replace("Compare inertia", "Inertia, again"));
    assert.equal(await ev("!!window.demo.boards.undo"), false, "nothing left to take back");

    await menu("More on this Board", "Remove board");
    await until(`!window.demo.server.files()["inertia-again"]`, "removed");
    assert.equal(await text(".board-title b"), "Spare parts", "the next one shows");
    await press(note("Inertia, again removed"), "Undo");
    await until(`window.demo.server.pins.has("inertia-again/c1")`, "back with its cards and their copies");
    assert.equal(await selected(), "Inertia, again");
    assert.equal(await file("inertia-again"), first.replace("Compare inertia", "Inertia, again"));
  },
);

test("a copy a request didn't bring is asked for again, and one that is written later shows", options, async () => {
  await open("runs");
  await toBoard();
  // the server's next copies don't come
  await ev(`(() => {
    const s = window.demo.server.server, read = s.pin;
    window.lost = true;
    s.pin = (...a) => window.lost ? Promise.reject(new Error("Failed to fetch")) : read(...a);
  })()`);
  // another window drops a run: its card first, its copy a moment later
  await ev(`window.demo.server.edit("compare-inertia", window.demo.server.files()["compare-inertia"] +
    '\\n[[card]]\\nid = "c3"\\nmodel = "Drive"\\nsize = "M"\\npinned = "3"\\n')`);
  const gone = `!!${cardOn("Run 3")}?.querySelector(".pb-board-gone")`;
  await until(`!!${cardOn("Run 3")}`, "the other window's card");
  await sleep(1300);
  assert.equal(await ev(gone), false, "a request that failed is no copy that is gone");
  await ev("window.lost = false");
  await until(gone, "asked again by itself: the server has none");
  await ev(`window.demo.server.server.keepPin("compare-inertia", "c3",
    { runs: [{ n: 3, sub: "", curve: { times: [0, 1], values: [0, 1] } }] })`);
  await until(`!!${cardOn("Run 3")}?.querySelector("polyline")`, "written, and told: it shows");
  assert.equal(await ev(gone), false);
});

test("two pages: a change made on an older Board is made again on the newer one, and both hold", options, async () => {
  await open("figures");
  await toBoard();
  // another page puts a card on it, and this one hasn't heard
  await ev(`(() => { const s = window.demo.server; s.set({ deaf: true });
    s.edit("compare-damping", s.files()["compare-damping"] + '\\n[[card]]\\nid = "x1"\\nkind = "variable"\\nname = "x"\\nsize = "S"\\n'); })()`);
  await press(cardOn("mass"), "Remove mass");
  await until(
    `window.demo.server.files()["compare-damping"].includes("x1") && !window.demo.server.files()["compare-damping"].includes("mass")`,
    "both",
  );
  assert.deepEqual(await cards(), ["Figure 1", "damping", "x"], "and this page shows both");
  // it removes the Board: a change made here isn't written, and says so
  await ev(`window.demo.server.edit("compare-damping", null)`);
  await press(cardOn("x"), "Remove x");
  await until(`!!${note("Compare damping was removed, so this change isn't kept")}`, "said");
  assert.deepEqual(await files(), ["energy"], "the removal holds");
  assert.equal(await text(".board-title b"), "Energy");
});

test("a change made while a slow rename is on its way is kept, under the new name", options, async () => {
  await open("runs");
  await toBoard();
  const columns = (file: string, n: number) =>
    ev(`window.demo.boards.change("${file}", (b) => ({ ...b, columns: ${n} }))`);
  await ev("window.demo.server.set({ slow: 400 })");
  await ev(`window.demo.boards.rename("compare-inertia", "Inertia")`);
  await sleep(100);
  await columns("compare-inertia", 4);
  await until(`window.demo.server.files().inertia?.includes("columns = 4")`, "kept in the file under the new name");
  assert.deepEqual(await files(), ["inertia", "spare"]);
  assert.equal(await selected(), "Inertia");
  assert.equal(await ev(`!!${note("was removed")}`), false, "and nothing is said to be gone");
  // one that waits for the server to be back, then a rename: it goes along too
  await ev("window.demo.server.set({ slow: 0, down: true })");
  await columns("inertia", 3);
  await sleep(100);
  await ev(`window.demo.server.set({ down: false })`);
  await ev(`window.demo.boards.rename("inertia", "Load")`);
  await until(`window.demo.server.files().load?.includes("columns = 3")`, "the waiting change too");
  // two renames in a row, and a change between them
  await ev("window.demo.server.set({ slow: 300 })");
  await ev(`window.demo.boards.rename("load", "One")`);
  await ev(`window.demo.boards.rename("load", "Two")`);
  await columns("load", 5);
  await until(`window.demo.server.files().two?.includes("columns = 5")`, "the last name, and the change");
  assert.deepEqual(await files(), ["spare", "two"]);
});

test("save: resolves once every change and copy is kept, and names what waits", options, async () => {
  await open("runs");
  await toBoard();
  const columns = (file: string, n: number) =>
    ev(`window.demo.boards.change("${file}", (b) => ({ ...b, columns: ${n} }))`);
  const names = () => ev<string[]>("window.demo.boards.unsavedNames");
  /** `save` begun and not awaited, as the window closes; `saved()`: "kept", the reason, or nothing yet. */
  const save = (as = "saved") =>
    ev(`(window.${as} = undefined,
      void window.demo.boards.save().then(() => (window.${as} = "kept"), (e) => (window.${as} = e.message)))`);
  const saved = (as = "saved") => ev<string | undefined>(`window.${as}`);
  assert.deepEqual(await names(), []);
  await save();
  await until(`window.saved === "kept"`, "nothing waits");

  // a slow server, and a second change while the first is on its way: kept only once both are
  await ev("window.demo.server.set({ slow: 500 })");
  await columns("compare-inertia", 4);
  await columns("compare-inertia", 3);
  assert.deepEqual(await names(), ["Compare inertia"]);
  await save();
  await save("again"); // the window closed again while it runs
  await sleep(700);
  assert.equal(await saved(), undefined, "one of the two is still on its way");
  assert.equal(await saved("again"), undefined);
  await until(`window.saved === "kept" && window.again === "kept"`, "both");
  assert.match(await file("compare-inertia"), /columns = 3/);
  assert.deepEqual(await names(), []);

  // a rename and a removal on their way are waited for too
  await columns("spare", 2);
  await ev(`window.demo.boards.rename("compare-inertia", "Inertia")`);
  await ev(`window.demo.boards.remove("spare")`);
  assert.deepEqual((await names()).sort(), ["Inertia", "Spare parts"]);
  await save();
  await until(`window.saved === "kept"`, "renamed and removed");
  assert.deepEqual(await files(), ["inertia"]);

  // a card dropped: the Board, then the copy the card keeps
  await ev("window.demo.boards.close()");
  await page.settle();
  await out(run(1));
  await drop(await cell(3, 2));
  const had = (await pins()).length;
  await save();
  await until(`window.saved === "kept"`, "the card and its copy");
  assert.equal((await pins()).length, had + 1, "the copy is there when it resolves");

  // a pin: its copy is being made, then kept
  await ev("window.demo.server.set({ slow: 0 })");
  await toBoard();
  await press(cardOn("Newest run"), "Pin");
  await until(`window.demo.server.pins.size === ${had + 2}`, "pinned");
  await ev("window.demo.server.set({ slow: 500 })");
  await press(`document.querySelector("${BOARD} .board-cell:has([aria-pressed=true])")`, "Pinned to");
  await press(`document.querySelector("${BOARD} .board-cell:has([aria-pressed=false])")`, "Pin");
  assert.deepEqual(await names(), ["Inertia"]);
  await save();
  await until(`window.saved === "kept"`, "unpinned and pinned");
  assert.deepEqual(await names(), []);
});

test("save: rejects with why when a change can't be kept, and sends at once when it can again", options, async () => {
  await open("figures");
  await toBoard();
  const save = () => ev<string>(`window.demo.boards.save().then(() => "kept", (e) => e.message)`);
  const names = () => ev<string[]>("window.demo.boards.unsavedNames");

  // out of reach: the changes wait, named, and the save says why
  await ev("window.demo.server.set({ down: true })");
  await press(cardOn("mass"), "Remove mass");
  await until(`!!${note("The server is out of reach")}`, "said");
  assert.deepEqual(await names(), ["Compare damping"]);
  assert.equal(await save(), "The server is out of reach");
  assert.deepEqual(await names(), ["Compare damping"], "and nothing was given up");
  // back: what waits out a long backoff goes at once, not when its time is up
  await ev("window.demo.server.set({ down: false })");
  const from = Date.now();
  assert.equal(await save(), "kept");
  assert.ok(Date.now() - from < 2000, "sent at once");
  assert.doesNotMatch(await file("compare-damping"), /"mass"/);

  // refused while it saves: it is taken back, and the save says so
  await ev("window.demo.server.set({ closed: true, slow: 300 })");
  await press(cardOn("damping"), "Remove damping");
  await until("document.querySelectorAll('.board-cell').length === 1", "taken off");
  // closed again while it saves: both hear of it
  const both = await ev<string[]>(`Promise.all([0, 1].map(() =>
    window.demo.boards.save().then(() => "kept", (e) => e.message)))`);
  assert.deepEqual(both, ["You may only look at this hub", "You may only look at this hub"]);
  assert.equal(await save(), "kept", "nothing waits after that");

  // another window changed the Board first: the change is made again on theirs, and then it is kept
  await ev("window.demo.server.set({ closed: false, deaf: true })");
  await ev(`window.demo.server.edit("compare-damping",
    window.demo.server.files()["compare-damping"].replace("columns = 6", "columns = 4"))`);
  await press(cardOn("damping"), "Remove damping");
  await until("document.querySelectorAll('.board-cell').length === 1", "taken off");
  assert.equal(await save(), "kept");
  assert.match(await file("compare-damping"), /columns = 4/);
  assert.doesNotMatch(await file("compare-damping"), /"damping"/);

  // another window removed the Board a change was waiting for
  await ev(`window.demo.server.edit("compare-damping", null)`);
  await press(cardOn("Figure 1"), "Remove Figure 1");
  await until(`!(${cardOn("Figure 1")})`, "taken off");
  assert.equal(await save(), "Compare damping was removed, so this change isn't kept");

  // a Board the server can't write: its own reason
  await ev(`window.demo.server.set({ slow: 0, deaf: false }); window.demo.server.block("energy", "The disk is full")`);
  await ev(`window.demo.boards.change("energy", (b) => ({ ...b, columns: 3 }))`);
  await until(`window.demo.boards.unsaved.size === 1`, "said");
  assert.deepEqual(await names(), ["Energy"]);
  assert.equal(await save(), "The disk is full");
  await ev(`window.demo.server.block("energy", null)`);
  await until(`window.demo.boards.unsaved.size === 0`, "written");
  assert.equal(await save(), "kept");
  assert.deepEqual(await names(), []);
});

test("Boards that can't be read are not shown as none: it is said, and they are read again", options, async () => {
  await page.navigate("about:blank");
  await page.navigate(`${url}?app=figures&down`);
  await until(`!!document.body.dataset.ready && !!${note("The server is out of reach")}`, "said");
  // the key shows a Board of no file, which says so, and not that the folder has none
  await toBoard();
  assert.match(await text(`${BOARD} .board-empty`), /^The folder's Boards aren't read yet\.\nThey show here/);
  await ev("window.demo.server.set({ down: false })");
  await until(`(${tab("Compare damping")})?.ariaSelected === "true"`, "read again by itself, and shown");
  assert.equal(await ev("window.demo.boards.loaded"), true);
  assert.equal(await ev(`document.querySelectorAll("${BOARD} [role=tab]").length`), 2, "the empty one is gone");
  assert.deepEqual(await files(), ["compare-damping", "energy"], "nothing was written");

  // read once, they stay while the server is away
  await press(note("The server is out of reach"), "Dismiss");
  await until(`!${note("The server is out of reach")}`, "the note is gone");
  await ev("window.demo.server.set({ down: true }); window.demo.server.edit('energy', 'name = \"Power\"\\n')");
  await sleep(300);
  assert.equal(await ev(`!!${note("The server is out of reach")}`), false, "the app says that itself");
  assert.equal(await ev(`!!${tab("Energy")}`), true);
  await ev("window.demo.server.set({ down: false })");
  await until(`!!${tab("Power")}`, "read again by itself");
});

test("the server away: changes are kept and sent when it is back; refused: said, and taken back", options, async () => {
  await open("figures");
  await toBoard();
  await ev("window.demo.server.set({ down: true })");
  await press(cardOn("mass"), "Remove mass");
  await until(`!!${note("The server is out of reach")}`, "said once");
  await press(cardOn("damping"), "Remove damping");
  await until("document.querySelectorAll('.board-cell').length === 1", "shown all the same");
  assert.equal(await ev("window.demo.boards.unsent()"), true);
  await ev("window.demo.server.set({ down: false })");
  await until(
    `!/mass|damping"/.test(window.demo.server.files()["compare-damping"].replace(/^name.*/m, ""))`,
    "both sent",
  );
  await until("!window.demo.boards.unsent()", "nothing waits");

  // a person who may only look at a shared hub changes nothing
  const kept = await file("compare-damping");
  await ev("window.demo.server.set({ closed: true })");
  await press(cardOn("Figure 1"), "Remove Figure 1");
  await until(`!!${note("You may only look at this hub")}`, "said");
  await until("document.querySelectorAll('.board-cell').length === 1", "the card is back");
  assert.equal(await file("compare-damping"), kept);
});

test(
  "a Board that can't be written says so until it is; a file that is no Board is said and left",
  options,
  async () => {
    await open("figures");
    await ev(`window.demo.server.edit("board-3", 'name = "Board 3"\\ncolumns = [6\\n')`);
    await toBoard();
    await until(`!!document.querySelector(".board-bad li")`, "the bad file");
    assert.match(
      await text(".board-bad"),
      /^board-3\.toml isn't a Board file \(line \d+: .*\); Julix leaves it as it is$/,
    );
    await ev(`window.demo.server.block("compare-damping", "the disk is full")`);
    await press(cardOn("mass"), "Remove mass");
    await until(`!!${note("Compare damping isn't saved: the disk is full")}`, "said");
    assert.equal(
      await text(".board-unsaved"),
      "Compare damping isn't saved: the disk is full Julix keeps the change and tries again until it is written.",
    );
    await shot("unsaved");
    await ev(`window.demo.server.block("compare-damping", null)`);
    await until(`!!${note("Compare damping is saved")}`, "said again");
    await until(`!document.querySelector(".board-unsaved")`, "and the line gone");
    await menu("More on this Board", "New board");
    await until(`!!window.demo.server.files()["board-4"]`, "a new Board skips the name of the bad file");
  },
);

test(
  "another folder: its own Boards, nothing of the first; a read-only one says where its Boards are",
  options,
  async () => {
    await open("runs");
    await toBoard();
    await ev(`${cardOn("Newest run")}.focus()`);
    await page.key("Delete");
    await until("!!window.demo.boards.undo", "something to take back");
    await ev(`window.demo.open("/other")`);
    await until("window.demo.boards.loaded && window.demo.boards.list.length === 0", "none there");
    assert.deepEqual(await ev("[window.demo.boards.on, !!window.demo.boards.undo]"), [false, false]);
    await toBoard();
    assert.equal(await text(".board-title b"), "Board 1", "a new one, not yet in a file");
    assert.deepEqual(await files(), []);
    await ev("window.demo.boards.close()");
    await page.settle();
    await out(run(2));
    await drop(await centre(`document.querySelector(".board-empty")`));
    await until(`!!window.demo.server.files()["board-1"]`, "kept on the drop");

    await open("figures", "&boards=scratch");
    await toBoard();
    assert.equal(
      await text(".board-where"),
      "This example is read-only, so its Boards are kept in a scratch folder outside it: ~/lab/boards/compare-damping.toml. The system may clear it; Save board as… keeps a copy.",
    );
  },
);

test("the Board key and the focus: to the Board, and back to where it was in the work", options, async () => {
  await open("figures");
  await ev(`${FIGURE}.focus()`);
  await ev(`document.querySelector(".board-key").click()`);
  await until(`document.activeElement === document.querySelector(".board-view")`, "the Board has it");
  assert.equal(await ev(`document.querySelector(".board-key").title`), "Back to pendulum.jl (Alt B)");
  await ev(`document.querySelector(".board-key").click()`);
  await until(`document.activeElement === ${FIGURE}`, "where it was");
  assert.equal(await ev(`document.querySelector(".board-key").title`), "Board (Alt B)");
});

test(
  "the switch: a run notch's bay in the view that comes is told to measure again once it has landed",
  options,
  async () => {
    await open("figures");
    await ev(`(() => {
    window.told = [];
    for (const layer of document.querySelectorAll(".board-layer")) {
      const bay = document.createElement("i");
      bay.className = "bay";
      bay.addEventListener("pb:avoid", () => window.told.push([layer.className.split("-").at(-1), getComputedStyle(layer).transform]));
      layer.append(bay);
    }
  })()`);
    const lands = (view: string) =>
      until(`window.told.some((t) => t[0] === "${view}" && t[1] === "none")`, `${view} landed`);
    await ev(`document.querySelector(".board-key").click()`);
    await lands("board");
    await ev(`window.told = []; document.querySelector(".board-key").click()`);
    await lands("work");
  },
);

test("dark: the Boards of both apps", {
  ...options,
  skip: options.skip || !process.env.FOLDER_BOARD_SHOTS,
}, async () => {
  for (const app of ["figures", "runs"] as const) {
    await open(app, "&theme=dark");
    await toBoard();
    await shot(`${app}-dark`);
  }
});
