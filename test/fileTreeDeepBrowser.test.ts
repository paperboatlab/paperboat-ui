import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// Deep folders in Chromium (fileTreeDeep.page.tsx, paperboat-ui#358, #359): a hub eight levels deep in a 240 px panel.
// It starts with its top level and the open file's folders, revealed; the open folders are kept per `keep`; Collapse
// all; a single-folder chain is one row. Past the third level the indent narrows, with guide lines; the band names
// the folders above once the innermost is on the third level, and its crumbs, the root and `…` go back up; Left and
// Backspace go up a level and only Del deletes; names are cut in the middle, and a row's tooltip has its path. A
// folder's own emoji is set from its menu. FILES_SHOTS=<dir> saves the screenshots, light and dark.
// Skipped where no Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("file-tree-deep", { width: 300, height: 540 });
  url = await page.bundle("test/fileTreeDeep.page.tsx");
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const open = async (keep: string, theme = "light", more = "") => {
  await page.navigate(`${url}?theme=${theme}&keep=${keep}${more}`);
  await page.until('document.querySelectorAll("[role=treeitem]").length');
  await ev("document.fonts.ready.then(() => true)");
  await sleep(250);
};
// the head's Collapse all, in ⋯ (paperboat-ui#381)
const collapseAll = async () => {
  await ev(`(document.querySelector(".files-more-key").click(), true)`);
  await page.until(
    `!![...document.querySelectorAll('[role^="menuitem"]')].find((i) => /Collapse all/.test(i.textContent))`,
  );
  await ev(
    `([...document.querySelectorAll('[role^="menuitem"]')].find((i) => /Collapse all/.test(i.textContent)).click(), true)`,
  );
};
const told = () => ev<string[]>("window.told.splice(0)");
const row = (p: string) => `document.querySelector('[role=treeitem][data-path="${p}"]')`;
const shown = () => ev<string[]>(`[...document.querySelectorAll("[role=treeitem]")].map((r) => r.dataset.path)`);
const band = () =>
  ev<{ crumbs: string[]; inner: string } | null>(`(() => {
    const b = document.querySelector(".file-band");
    return b && {
      crumbs: [...b.querySelectorAll(".file-band-line:not(.in) .file-crumb")].map((c) => c.textContent),
      inner: ((n) => n.getAttribute("aria-label") ?? n.textContent)(b.querySelector(".file-band-line.in .file-crumb-nm")),
    };
  })()`);
// the folder holding the first row in view under the band (its name), which the band's second line names
const under = () =>
  ev<string>(`(() => {
    const b = document.querySelector(".file-band").getBoundingClientRect().bottom;
    const r = [...document.querySelectorAll("[role=treeitem]")].find((r) => r.getBoundingClientRect().bottom > b + 1);
    return r.dataset.path.split("/").slice(-2)[0];
  })()`);
const scrollTo = async (y: number) => {
  await ev(`(document.querySelector(".files-tree").scrollTop = ${y}, true)`);
  await sleep(120);
};
const focused = () => ev<string | undefined>("document.activeElement?.dataset?.path");
const P = "projects/heat-exchanger-redesign/2026-q4-experiments/counterflow-configuration/batch-07-overnight-runs";
const CAL = `${P}/raw-measurements/thermocouple-array-north/calibration-2026-12-11`;
const FILE = `${CAL}/thermocouple-calibration-results-final.csv`;

test(
  "it starts with its top level and the open file's folders, the file in view; the band names the folders above",
  options,
  async () => {
    await open("start");
    const rows = await shown();
    // the top level, a chain joined into one row, and the open file's folders down to it
    assert.ok(rows.includes("Literature") && rows.includes("Figures") && rows.includes("README.md"));
    assert.ok(rows.includes("archive/2025/q3"), "archive › 2025 › q3 is one row");
    assert.equal(await ev(`${row("archive/2025/q3")}.querySelector(".nm").textContent`), "archive/2025/q3");
    assert.ok(!rows.includes("Literature/counterflow-papers.md"), "Literature starts closed");
    assert.ok(!rows.includes("projects/pump-sizing-study/pump-curve.csv"), "a folder off the path stays closed");
    assert.ok(rows.includes(FILE), "the open file's folders are open");
    assert.ok(!rows.includes(`${P}/raw-measurements/processed`), "its folder's other folders stay closed");
    // revealed: its row is in view
    const r = await ev<{ top: number; bottom: number; view: [number, number] }>(`(() => {
    const r = ${row(FILE)}.getBoundingClientRect(), t = document.querySelector(".files-tree").getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, view: [t.top, t.bottom] };
  })()`);
    // (the panel's foot may take a pixel or two once the fonts have loaded, after the scroll)
    assert.ok(r.top >= r.view[0] - 1 && r.bottom <= r.view[1] + 4, `the open file in view: ${JSON.stringify(r)}`);
    // scrolled on, the band names the folders above the rows in view
    await scrollTo(await ev<number>(`${row(`${P}/raw-measurements`)}.offsetTop`));
    const b = await band();
    assert.ok(b, "the band shows");
    assert.equal(b.inner, await under(), "the folder of the first row under the band");
    assert.equal(b.crumbs[0], "thermal-lab", "the root first");
    assert.ok(b.crumbs.includes("…"), "the folders with no room are under …");
  },
);

test(
  "shallow rows keep 14 px a level, deeper rows 6 px with guide lines; names are cut in the middle",
  options,
  async () => {
    await open("indent");
    const pad = (p: string) => ev<number>(`parseFloat(${row(p)}.style.paddingLeft)`);
    assert.equal(await pad("projects"), 8);
    assert.equal(await pad("projects/heat-exchanger-redesign"), 22);
    assert.equal(await pad("projects/heat-exchanger-redesign/2026-q4-experiments"), 36);
    assert.equal(await pad("projects/heat-exchanger-redesign/2026-q4-experiments/counterflow-configuration"), 42);
    assert.equal(await pad(FILE), 72, "level 9: 8 + 28 + 6 × 6");
    assert.equal(
      await ev<number>(`${row(FILE)}.querySelectorAll(".file-guide").length`),
      8,
      "a guide line a level above it",
    );
    // the long name is cut in the middle to its room, keeping its end and extension; its whole name is its label
    const cut = await ev<{ text: string; fits: boolean; label: string }>(`(() => {
      const nm = ${row(FILE)}.querySelector(".nm");
      return { text: nm.textContent, fits: nm.scrollWidth <= nm.clientWidth, label: nm.getAttribute("aria-label") };
    })()`);
    // (its sibling …-raw.csv cuts alike to ther….csv: each keeps a little more of its end, so they read apart)
    assert.match(cut.text, /^ther[a-z-]*…[a-z-]*\.csv$/, cut.text);
    assert.ok(cut.fits, "it fits");
    assert.equal(cut.label, "thermocouple-calibration-results-final.csv");
    // a name that fits is whole
    assert.equal(
      await ev<boolean>(
        `(() => { const h = ${row("README.md")}.querySelector(".nm-head"); return h.scrollWidth <= h.clientWidth; })()`,
      ),
      true,
    );
    // a name drawn as a head and a tail reads as two words ("start-h ere.md"): its whole name is its label
    const split = await ev<[string, string | null][]>(
      `[...document.querySelectorAll(".nm:has(.nm-tail)")].map((n) => [n.textContent, n.getAttribute("aria-label")])`,
    );
    assert.ok(split.length > 0, "a name that fits is drawn as a head and a tail");
    for (const [text, label] of split) assert.equal(label, text, "the whole name is the label");
    // a shallow tree: no guide lines
    await ev(`(${row("projects")}.click(), true)`); // shut projects: nothing deeper than the top shows
    await sleep(100);
    assert.equal(await ev<number>(`document.querySelectorAll(".file-guide").length`), 0);
  },
);

test(
  "the band: only for a folder on the third level or deeper; a crumb, the root and … go back up, rows never move sideways",
  options,
  async () => {
    await open("band");
    await scrollTo(0);
    assert.equal(await band(), null, "at the top, no band");
    // the first rows of projects' second level: the innermost folder is on the second level, so no band
    const y = (p: string) => ev<number>(`${row(p)}.offsetTop`);
    await scrollTo((await y("projects/heat-exchanger-redesign/2026-q4-experiments")) + 2);
    assert.equal(await band(), null, "two levels: nothing new");
    await scrollTo((await y(`${P}/raw-measurements`)) + 2);
    const b = await band();
    assert.equal(b?.inner, await under(), "the folder holding the first row in view under the band");
    const left = await ev<number>(`${row(FILE)}.getBoundingClientRect().left`);
    // a crumb: up to its folder, chosen, its row under the band
    const name = await ev<string>(`(() => {
      const c = [...document.querySelectorAll(".file-band-line:not(.in) .file-crumb:not(.root):not(.more)")].at(-1);
      c.click();
      return c.getAttribute("aria-label").replace("Up to ", "");
    })()`);
    await sleep(150);
    const to = (await focused()) ?? "";
    assert.ok(to.endsWith(`/${name}`) && FILE.startsWith(`${to}/`), `up to ${name}: ${to}`);
    assert.equal(await ev(`${row(to)}.classList.contains("on")`), true, "chosen");
    const where = await ev<{ row: number; band: number }>(`(() => ({
    row: ${row(to)}.getBoundingClientRect().top,
    band: document.querySelector(".file-band")?.getBoundingClientRect().bottom ?? document.querySelector(".files-tree").getBoundingClientRect().top,
  }))()`);
    assert.ok(where.row >= where.band - 1, `its row under the band: ${JSON.stringify(where)}`);
    assert.equal(await ev<number>(`${row(FILE)}.getBoundingClientRect().left`), left, "rows keep their indent");
    // … lists the folders with no room; one goes up to it
    await scrollTo((await y(FILE)) - 60);
    await ev(`(document.querySelector(".file-band .file-crumb.more").click(), true)`);
    await sleep(100);
    const hidden = await ev<string[]>(
      `[...document.querySelectorAll(".file-crumb-menu .menu-item")].map((m) => m.textContent.trim())`,
    );
    assert.ok(hidden[0] === "projects", `the outermost first: ${hidden}`);
    await ev(`([...document.querySelectorAll(".file-crumb-menu .menu-item")][0].click(), true)`);
    await sleep(150);
    assert.equal(await focused(), "projects");
    // the root goes back to the top
    await scrollTo((await y(FILE)) - 60);
    await ev(`(document.querySelector(".file-band .file-crumb.root").click(), true)`);
    await sleep(150);
    assert.equal(await ev<number>(`document.querySelector(".files-tree").scrollTop`), 0);
    assert.equal(await band(), null);
  },
);

test(
  "a row's name reads as one line, whole or cut (innerText: what a host's tests and copy read)",
  options,
  async () => {
    await open("lines");
    const names = await ev<string[]>(`[...document.querySelectorAll(".file-row .nm")].map((n) => n.innerText)`);
    assert.ok(names.length > 3);
    for (const n of names) assert.ok(!n.includes("\n"), JSON.stringify(n));
    assert.ok(
      names.some((n) => n.length > 12 && !n.includes("…")),
      "a long name that fits is whole",
    );
  },
);

test(
  "a host that doesn't bound the tree (its panel body scrolls): the band, its padding and Up to follow that",
  options,
  async () => {
    await open("outer", "light", "&outer=1");
    const sizes = await ev<{ tree: number; rows: number; outer: number }>(`(() => {
    const t = document.querySelector(".files-tree");
    return { tree: t.clientHeight, rows: t.scrollHeight, outer: document.querySelector(".deep-demo-outer").clientHeight };
  })()`);
    assert.ok(
      sizes.tree >= sizes.rows && sizes.tree > sizes.outer,
      `the tree as tall as its rows: ${JSON.stringify(sizes)}`,
    );
    assert.equal(await ev(`document.querySelector(".files-tree").classList.contains("outer")`), true);
    // the block scrolled to the deep rows: the band, at that block's top
    const scrollOuter = (expr: string) =>
      ev(`(() => {
      const o = document.querySelector(".deep-demo-outer");
      o.scrollTop += (${expr}) - o.getBoundingClientRect().top;
      return true;
    })()`);
    await scrollOuter(`${row(`${P}/raw-measurements`)}.getBoundingClientRect().top + 2`);
    await sleep(150);
    const b = await band();
    assert.ok(b, "the band shows");
    assert.equal(b?.inner, await under(), "it names the folder of the first row in view under it");
    const at = await ev<{ band: number; outer: number; pad: string }>(`(() => {
    const o = document.querySelector(".deep-demo-outer");
    return { band: document.querySelector(".file-band").getBoundingClientRect().top, outer: o.getBoundingClientRect().top, pad: o.style.scrollPaddingTop };
  })()`);
    assert.ok(Math.abs(at.band - at.outer) <= 1, `stuck to the block's top: ${JSON.stringify(at)}`);
    assert.match(at.pad, /px$/, "the block's scroll padding keeps a revealed row out from under the band");
    // a crumb: up to its folder, its row just under the band
    await ev(
      `([...document.querySelectorAll(".file-band-line:not(.in) .file-crumb:not(.root):not(.more)")].at(-1).click(), true)`,
    );
    await sleep(150);
    const to = (await focused()) ?? "";
    const where = await ev<{ row: number; band: number; outer: number }>(`(() => ({
    row: ${row(to)}.getBoundingClientRect().top,
    band: document.querySelector(".file-band")?.getBoundingClientRect().bottom ?? 0,
    outer: document.querySelector(".deep-demo-outer").getBoundingClientRect().bottom,
  }))()`);
    assert.ok(
      where.row >= where.band - 1 && where.row < where.outer,
      `its row under the band, in view: ${JSON.stringify(where)}`,
    );
    // the root: back to the top of the tree
    await scrollOuter(`${row(FILE)}.getBoundingClientRect().top - 60`);
    await sleep(150);
    await ev(`(document.querySelector(".file-band .file-crumb.root").click(), true)`);
    await sleep(150);
    assert.equal(await ev<number>(`document.querySelector(".deep-demo-outer").scrollTop`), 0);
    assert.equal(await band(), null);
  },
);

test(
  "the open file is revealed however it was opened: its folders open, its row in view; renames keep folders open",
  options,
  async () => {
    await open("auto", "light", "&outer=1");
    await collapseAll();
    await sleep(100);
    assert.deepEqual(await shown(), ["Literature", "projects", "Figures", "archive/2025/q3", "README.md"]);
    // another file opened by the host (a link, search, back): its folders open and it comes into view
    const other = `${P}/raw-measurements/thermocouple-array-north/calibration-2026-11-27/fit_drift_model.jl`;
    await ev(`(window.host.open(${JSON.stringify(other)}), true)`);
    await sleep(200);
    assert.ok((await shown()).includes(other), "its row shows");
    const r = await ev<{ top: number; bottom: number; outTop: number; outBottom: number }>(`(() => {
    const r = ${row(other)}.getBoundingClientRect(), o = document.querySelector(".deep-demo-outer").getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, outTop: o.top, outBottom: o.bottom };
  })()`);
    assert.ok(r.top >= r.outTop && r.bottom <= r.outBottom, `in view: ${JSON.stringify(r)}`);
    assert.equal(await ev(`document.activeElement?.getAttribute("role")`), null, "the focus stays where it was");
    // shut by the user afterwards: it stays shut
    await collapseAll();
    await sleep(150);
    assert.ok(!(await shown()).includes(other));
    // a renamed open folder stays open, and the kept state follows it
    await ev(`(${row("Figures")}.click(), true)`);
    await sleep(50);
    await ev(`(window.host.rename("Figures", "Figs"), true)`);
    await sleep(150);
    assert.equal(await ev(`${row("Figs")}.getAttribute("aria-expanded")`), "true");
    const kept = await ev<string[]>(`JSON.parse(localStorage.getItem("pb-tree-open:auto"))`);
    assert.ok(kept.includes("Figs") && !kept.includes("Figures"), `kept: ${kept}`);
  },
);

test(
  "cuts: the extension kept, siblings told apart, CJK and emoji measured, nothing past the row",
  options,
  async () => {
    await open("names", "light", "&names=1");
    await ev(`(${row("Literature")}.click(), true)`);
    await sleep(200);
    const names = await ev<
      { path: string; label: string; over: boolean }[]
    >(`[...document.querySelectorAll("[role=treeitem][data-path^='Literature/']")].map((r) => {
    const nm = r.querySelector(".nm");
    return { path: r.dataset.path, label: nm.innerText, over: nm.scrollWidth > nm.clientWidth + 1 };
  })`);
    for (const n of names) {
      assert.ok(!n.over, `${n.label}: within its row`);
      const ext = n.path.match(/\.[a-z]{1,4}$/)?.[0];
      if (ext) assert.ok(n.label.endsWith(ext), `${n.label} keeps ${ext}`);
    }
    const labels = names.map((n) => n.label);
    assert.equal(new Set(labels).size, labels.length, `siblings read differently: ${labels}`);
    const fam = names.find((n) => n.path.includes("family"))!;
    assert.ok(fam.label.startsWith("👨‍👩‍👧‍👦"), `the joined emoji kept whole: ${fam.label}`);
    // a space where the name is cut into its head and tail is shown, not dropped ("script(2).jl", QA of Open in Julix)
    assert.equal(names.find((n) => n.path === "Literature/script (2).jl")?.label, "script (2).jl");
  },
);

test("keys: Left closes an open folder, else goes up; Backspace goes up; only Del deletes", options, async () => {
  await open("keys");
  await ev(`(${row(FILE)}.focus(), true)`);
  await page.key("ArrowLeft");
  assert.equal(await focused(), CAL, "Left on a file: up to its folder");
  await page.key("ArrowLeft");
  assert.equal(await focused(), CAL, "Left on an open folder closes it");
  assert.equal(await ev(`${row(CAL)}.getAttribute("aria-expanded")`), "false");
  await page.key("ArrowLeft");
  assert.equal(await focused(), `${P}/raw-measurements/thermocouple-array-north`, "then up");
  await page.key("Backspace");
  assert.equal(await focused(), `${P}/raw-measurements`, "Backspace goes up");
  assert.deepEqual(await told(), [], "Backspace never deletes");
  await page.key("Delete");
  assert.deepEqual(await told(), [`Delete ${P}/raw-measurements`]);
  await ev(`(${row("README.md")}.focus(), true)`);
  await page.key("Backspace");
  assert.equal(await focused(), "README.md", "nothing above the top level");
});

test("the open folders are kept per key; Collapse all closes them all", options, async () => {
  await open("kept");
  await ev(`(${row("Figures")}.click(), true)`);
  await sleep(100);
  assert.ok((await shown()).includes("Figures/drift.svg"));
  await open("kept");
  assert.ok((await shown()).includes("Figures/drift.svg"), "Figures still open after a reload");
  await open("other-hub");
  assert.ok(!(await shown()).includes("Figures/drift.svg"), "another hub keeps its own");
  await open("kept");
  await collapseAll();
  await sleep(100);
  assert.deepEqual(await shown(), ["Literature", "projects", "Figures", "archive/2025/q3", "README.md"]);
  await open("kept");
  const rows = await shown();
  assert.ok(!rows.includes("Figures/drift.svg"), "collapsed stays collapsed");
  assert.ok(rows.includes(FILE), "but the open file's folders open again");
});

test("a row's tooltip has its name and path, after a rest; rows have no native title", options, async () => {
  await open("tip");
  assert.equal(await ev(`document.querySelectorAll("[role=treeitem][title]").length`), 0);
  const at = await ev<{ x: number; y: number }>(
    `(() => { const r = ${row(FILE)}.getBoundingClientRect(); return { x: r.left + 60, y: r.top + 8 }; })()`,
  );
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y, pointerType: "mouse" });
  await sleep(150);
  assert.equal(await ev(`!!document.querySelector(".file-tip")`), false, "not at once");
  await sleep(450);
  assert.deepEqual(await ev(`[...document.querySelector(".file-tip").children].map((c) => c.textContent)`), [
    "thermocouple-calibration-results-final.csv",
    FILE,
  ]);
  assert.equal(
    await ev(`document.querySelector(".file-tip").classList.contains("bar-tip")`),
    true,
    "the kit's tooltip",
  );
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 290, y: 530, pointerType: "mouse" });
  await sleep(100);
  assert.equal(await ev(`!!document.querySelector(".file-tip")`), false);
});

test("a folder's own emoji: Set icon… from its menu, a search, a pick; Reset icon", options, async () => {
  await open("icons");
  assert.equal(await ev(`${row("Literature")}.querySelector(".file-emoji")?.textContent`), "📚");
  const menu = async (p: string) => {
    await ev(`(() => { const r = ${row(p)}.getBoundingClientRect();
      ${row(p)}.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.bottom - 4 })); return true; })()`);
    await sleep(100);
    return ev<string[]>(`[...document.querySelectorAll(".file-menu .menu-item")].map((m) => m.textContent.trim())`);
  };
  assert.deepEqual(await menu("Figures"), ["Rename…", "Set icon…", "Move to trashDel"]);
  const items = await menu("Literature");
  assert.ok(items.includes("Set icon…") && items.includes("Reset icon"));
  await ev(
    `([...document.querySelectorAll(".file-menu .menu-item")].find((m) => m.textContent.trim() === "Set icon…").click(), true)`,
  );
  await page.until(`!!document.querySelector(".pb-emoji-picker")`);
  assert.equal(
    await ev(`document.activeElement.classList.contains("pb-emoji-search")`),
    true,
    "the search has the focus",
  );
  assert.equal(await ev(`document.querySelector(".pb-emoji-cell.on")?.textContent`), "📚", "its icon is marked");
  await page.send("Input.insertText", { text: "rocket" });
  await sleep(100);
  assert.deepEqual(await ev(`[...document.querySelectorAll(".pb-emoji-cell")].map((c) => c.textContent)`), ["🚀"]);
  await page.key("Enter");
  await sleep(100);
  assert.deepEqual(await told(), ["Icon of Literature: 🚀"]);
  assert.equal(await ev(`!!document.querySelector(".pb-emoji-picker")`), false);
  assert.equal(await ev(`${row("Literature")}.querySelector(".file-emoji")?.textContent`), "🚀");
  // Esc closes it; Reset icon in its foot
  await menu("Literature");
  await ev(
    `([...document.querySelectorAll(".file-menu .menu-item")].find((m) => m.textContent.trim() === "Set icon…").click(), true)`,
  );
  await page.until(`!!document.querySelector(".pb-emoji-picker")`);
  assert.equal(await ev(`document.querySelector(".pb-emoji-picker").textContent.includes("Recent")`), true);
  await page.key("Escape");
  await sleep(100);
  assert.equal(await ev(`!!document.querySelector(".pb-emoji-picker")`), false);
  await menu("Literature");
  await ev(
    `([...document.querySelectorAll(".file-menu .menu-item")].find((m) => m.textContent.trim() === "Reset icon").click(), true)`,
  );
  await sleep(100);
  assert.deepEqual(await told(), ["Icon of Literature reset"]);
  assert.equal(await ev(`!!${row("Literature")}.querySelector(".file-emoji")`), false);
  assert.equal(await ev(`!!${row("Literature")}.querySelector(".pb-icon")`), true, "the folder icon again");
});

test(
  "the screenshots, light and dark: the band, …, the top, a tooltip, the picker, an unbound host, cuts",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await open(`shots-${theme}`, theme);
      await scrollTo(await ev<number>(`${row(`${P}/raw-measurements`)}.offsetTop`));
      page.save("FILES_SHOTS", `band-${theme}`, await page.shot());
      await ev(`(document.querySelector(".file-band .file-crumb.more").click(), true)`);
      await sleep(100);
      page.save("FILES_SHOTS", `more-${theme}`, await page.shot());
      await page.key("Escape");
      await scrollTo(0);
      await sleep(100);
      page.save("FILES_SHOTS", `top-${theme}`, await page.shot());
      const at = await ev<{ x: number; y: number }>(
        `(() => { const r = ${row(FILE)}.getBoundingClientRect(); return { x: r.left + 60, y: r.top + 8 }; })()`,
      );
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y, pointerType: "mouse" });
      await sleep(600);
      page.save("FILES_SHOTS", `tip-${theme}`, await page.shot());
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 290, y: 530, pointerType: "mouse" });
      await ev(`(() => { const r = ${row("Figures")}.getBoundingClientRect();
      ${row("Figures")}.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.bottom - 4 })); return true; })()`);
      await sleep(100);
      page.save("FILES_SHOTS", `menu-${theme}`, await page.shot());
      await ev(
        `([...document.querySelectorAll(".file-menu .menu-item")].find((m) => m.textContent.trim() === "Set icon…").click(), true)`,
      );
      await page.until(`!!document.querySelector(".pb-emoji-picker")`);
      await sleep(100);
      page.save("FILES_SHOTS", `picker-${theme}`, await page.shot());
      await page.key("Escape");
      // a host that doesn't bound the tree: the band over the block that scrolls it; cuts of CJK, emoji and siblings
      await open(`shots-outer-${theme}`, theme, "&outer=1&names=1");
      await ev(`(() => {
      const o = document.querySelector(".deep-demo-outer");
      o.scrollTop += ${row(`${P}/raw-measurements`)}.getBoundingClientRect().top - o.getBoundingClientRect().top + 2;
      return true;
    })()`);
      await sleep(200);
      page.save("FILES_SHOTS", `outer-band-${theme}`, await page.shot());
      await ev(`(document.querySelector(".deep-demo-outer").scrollTop = 0, true)`);
      await ev(`(${row("Literature")}.click(), true)`);
      await sleep(200);
      page.save("FILES_SHOTS", `cuts-${theme}`, await page.shot());
    }
  },
);
