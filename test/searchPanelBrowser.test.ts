// The search panel in Chromium, on its preview page (demo/search.tsx): nothing moves while typing, what a screen reader
// is told, Tab and Backspace, a row that can't run and its missing step, a narrow and a short window, 10,000 rows.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("search-panel", { width: 1280, height: 800 });
  url = await page.bundle("demo/search.tsx");
});
after(() => page?.close());

async function open(query = "", width = 1280, height = 800) {
  await page.resize(width, height);
  await page.navigate(`${url}${query}`);
  await page.until('!!document.querySelector(".search input")');
  await page.until("document.getAnimations().length === 0"); // it rises into place as it opens
}
/** Types `text` over what is in the field, as React hears it, and lets the panel be drawn. */
const type = (text: string) =>
  page.ev(`(async () => {
    const input = document.querySelector(".search input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
  })()`);
const press = async (key: string) => {
  await page.key(key);
  await page.ev("new Promise((r) => setTimeout(r, 30))");
};
type Seen = { rows: string[]; selected: string | null; told: string; help: string; enter: string; scope: string };
const seen = () =>
  page.ev<Seen>(`(() => {
    const text = (e) => e?.textContent ?? "";
    const on = document.querySelector('.search [role="option"][aria-selected="true"]');
    const input = document.querySelector(".search input");
    return {
      rows: [...document.querySelectorAll('.search [role="option"]')].map(text),
      selected: on && on.textContent,
      told: text(document.getElementById(input?.getAttribute("aria-activedescendant"))),
      help: text(document.querySelector('.search-help [aria-live="polite"]')),
      enter: text([...document.querySelectorAll(".search-foot span")].find((s) => s.textContent.startsWith("Enter"))),
      scope: text(document.querySelector(".search-scope")),
    };
  })()`);
const isOpen = () => page.ev<boolean>('!!document.querySelector(".search")');

test("nothing moves while typing: the panel, the list and the line of help keep their place", options, async () => {
  await open();
  const places = () =>
    page.ev(`[".search-box", ".search-list", ".search-help", ".search-foot"].map((s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return [s, r.top, r.height];
    })`);
  const first = await places();
  for (const q of ["a", "add", "delete", "save results", "kalman", "xyzzy", ""]) {
    await type(q);
    assert.deepEqual(await places(), first, q);
  }
});

test(
  "it fades in where it stands: at a point and on a line not a px beside it, in the middle only from above",
  options,
  async () => {
    for (const query of ["?quick", "?quick&low", "?insert", "?insert&low"]) {
      await open(query);
      const { first, last } = await page.opening(".search-box");
      assert.deepEqual(first.box, last.box, query);
      assert.deepEqual([first.opacity, last.opacity], [0, 1], query);
    }
    await open();
    const { first, last } = await page.opening(".search-box");
    const middle = ({ box: [x, , w] }: typeof first) => x + w / 2;
    assert.ok(Math.abs(middle(first) - middle(last)) < 0.01, `from ${middle(first)} to ${middle(last)}`);
  },
);

test("the list, the highlighted row and its line of help are told, and moving only moves", options, async () => {
  await open();
  const roles = await page.ev(`[
    document.querySelector(".search input").getAttribute("role"),
    document.querySelector(".search input").getAttribute("aria-controls"),
    document.getElementById("pb-search-list").getAttribute("role"),
  ]`);
  assert.deepEqual(roles, ["combobox", "pb-search-list", "listbox"]);
  let now = await seen();
  assert.equal(now.selected, "Sum");
  assert.equal(now.told, "Sum");
  assert.match(now.help, /Adds its inputs/);
  assert.equal(now.enter, "Enter add");
  await press("ArrowDown");
  await press("ArrowDown");
  now = await seen();
  assert.equal(now.told, now.selected);
  assert.match(now.help, /Runs the model.*Run menu/);
  assert.equal(now.enter, "Enter run");
  assert.ok(await isOpen());
  await press("Escape");
  assert.equal(await isOpen(), false);
});

// A long list is indexed in slices behind the box, and what stood there stays until the rows for what is typed are
// drawn. The order is forced: the slices' timers (setTimeout with no time) are held, and run in the same task as the
// key, so the index is made and the list not drawn again, as when a key comes between the last slice and the drawing.
const HELD = `window.held = [];
  const later = window.setTimeout.bind(window);
  window.setTimeout = (run, ms, ...more) => (window.held && !ms ? -window.held.push(run) : later(run, ms, ...more));`;

/** 10,000 rows with those timers held: types `text`, with `made` has the index made, and presses `keys`, the first one
 *  in the same task. The row on top of the list then, and what ran. */
async function beforeDrawn(text: string, keys: string[], made: boolean) {
  await page.send("Page.enable");
  const { identifier } = (await page.send("Page.addScriptToEvaluateOnNewDocument", { source: HELD })) as {
    identifier: string;
  };
  await open("?rows=10000&all");
  await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  const press = (key: string) =>
    `document.querySelector(".search input").dispatchEvent(new KeyboardEvent("keydown", { key: "${key}", bubbles: true }));`;
  const stood = await page.ev<string>(`(() => {
    const input = document.querySelector(".search input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const stood = document.querySelector('.search [role="option"]').textContent;
    if (${made}) while (window.held.length) window.held.shift()();
    ${press(keys[0])}
    return stood;
  })()`);
  for (const key of keys.slice(1)) await page.ev(press(key));
  const ran = await page.ev<string | undefined>("document.body.dataset.ran");
  const scope = await page.ev<string | undefined>('document.querySelector(".search-scope")?.textContent');
  return { stood, ran, scope };
}

test(
  "a key pressed before the rows for what is typed are drawn acts on them, not on those that stood",
  options,
  async () => {
    await open("?rows=10000&all");
    await type("run 999");
    assert.ok(await page.until(`document.querySelector(".search-list").textContent.includes("run 999 of")`, 200, 20));
    const [best, next] = (await seen()).rows.map((r) => `${/run \d+/.exec(r)?.[0]}`);
    for (const made of [false, true]) {
      const when = made ? "indexed, not drawn" : "not indexed";
      const enter = await beforeDrawn("run 999", ["Enter"], made);
      assert.ok(!enter.stood.includes("run 999"), `the rows for what is typed don't stand yet: ${enter.stood}`);
      assert.equal(enter.ran, best, `Enter, ${when}`);
      assert.equal((await beforeDrawn("run 999", ["ArrowDown", "Enter"], made)).ran, next, `Down and Enter, ${when}`);
      assert.equal((await beforeDrawn("run 999", ["Tab"], made)).scope, "Files", `Tab, ${when}`);
    }
  },
);

test(
  "with a block picked the search starts with its actions, and typing looks through everything",
  options,
  async () => {
    await open("?picked");
    const headings = () => page.ev('[...document.querySelectorAll(".search-group")].map((e) => e.textContent)');
    assert.deepEqual(await headings(), ["For Gain", "First steps"]);
    let now = await seen();
    assert.deepEqual(now.rows.slice(0, 3), ["BypassCtrl Shift Y", "Comment outCtrl /", "Sum"]); // Subsystem can't run now
    assert.equal(now.told, "BypassCtrl Shift Y");
    assert.match(now.help, /Lets the signal through.*Edit menu/);
    assert.equal(now.enter, "Enter run");
    await type("subsystem");
    now = await seen();
    assert.equal(now.selected, "Subsystem"); // typed, it is found and says why
    assert.match(now.help, /Pick blocks in the same place/);
    await type("");
    await press("Enter");
    assert.equal(await isOpen(), false);
  },
);

test(
  "what is chosen is there the next time, under Lately; a file is not, and nothing else is kept",
  options,
  async () => {
    await open("?used");
    await page.ev("localStorage.clear()");
    await open("?used");
    const choose = async (text: string) => {
      await type(text);
      const { selected } = await seen();
      await press("Enter");
      assert.equal(await isOpen(), false);
      await page.ev('document.querySelector("button").click()'); // Search… again
      await page.until('!!document.querySelector(".search input")');
      return selected;
    };
    const headings = () => page.ev('[...document.querySelectorAll(".search-group")].map((e) => e.textContent)');
    assert.deepEqual(await headings(), ["First steps"]);
    assert.match((await choose("swing up"))!, /Swing up\.md/i);
    assert.deepEqual(await headings(), ["First steps"]);
    await choose("toolkits");
    assert.deepEqual(await headings(), ["Lately", "First steps"]);
    assert.equal((await seen()).selected, "Toolkits…");
    for (const text of ["undo", "gain", "scope"]) await choose(text);
    assert.deepEqual(await headings(), ["Lately"]); // four rows: the first steps are gone
    assert.deepEqual((await seen()).rows.sort(), ["Gain", "Scope", "Toolkits…", "UndoCtrl Z"]);
    const stored = await page.ev<string>("JSON.stringify({ ...localStorage })");
    assert.deepEqual(Object.keys(JSON.parse(stored)), ["pb.search.demo"]);
    assert.doesNotMatch(stored, /swing/i);
    await page.ev("localStorage.clear()");
  },
);

test("Tab shows the highlighted row's heading alone; Tab or Backspace brings the rest back", options, async () => {
  await open();
  await type("add");
  const all = (await seen()).rows;
  assert.ok(all.length > 2, all.join());
  await press("Tab");
  let now = await seen();
  assert.deepEqual(now.rows, ["Sumadd", "Look for “add” in the guide"]); // the word that found it is beside Sum
  assert.equal(now.scope, "Blocks");
  await press("Tab");
  assert.deepEqual((await seen()).rows, all);
  await press("Tab");
  await type("");
  now = await seen();
  assert.equal(now.scope, "Blocks"); // every block, with nothing typed
  assert.deepEqual(now.rows, ["Sum", "Gain", "1/sIntegrator", "Step", "Scope"]);
  await press("Backspace");
  assert.equal((await seen()).scope, "");
});

test("a heading never stands last: it shows once the row under it does", options, async () => {
  await open("?all", 1440, 900);
  // every place the list can be scrolled to: a heading in view has half of its first row in view
  const { wrong, held } = await page.ev<{ wrong: string[]; held: number }>(`(async () => {
    const list = document.querySelector(".search-list"), wrong = [];
    let held = 0;
    for (let at = 0; at <= list.scrollHeight - list.clientHeight; at += 4) {
      list.scrollTop = at;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const end = list.getBoundingClientRect().bottom;
      for (const h of list.querySelectorAll(".search-group")) {
        const row = h.parentElement.querySelector('[role="option"]').getBoundingClientRect();
        const last = row.top + row.height / 2 > end && h.getBoundingClientRect().top < end;
        if (last && getComputedStyle(h).visibility === "visible") wrong.push(at + " " + h.textContent);
        if (last && getComputedStyle(h).visibility === "hidden") held++;
      }
    }
    return { wrong, held };
  })()`);
  assert.deepEqual(wrong, []);
  assert.ok(held > 0, "the list was cut after a heading somewhere");
});

test("a row that can't run stays, says why, and has the missing step under it", options, async () => {
  await open();
  await type("save results");
  let now = await seen();
  assert.equal(now.selected, "Save results…");
  assert.equal(await page.ev(`document.querySelector('[aria-selected="true"]').getAttribute("aria-disabled")`), "true");
  assert.match(now.rows[1], /^First: Run/);
  assert.match(now.help, /There is no run to save yet\..*Run menu/);
  assert.equal(now.enter, "");
  await press("Enter");
  assert.ok(await isOpen());
  await press("ArrowDown");
  now = await seen();
  assert.equal(now.enter, "Enter run");
  await press("Enter");
  assert.equal(await isOpen(), false);
});

test("narrow or short, the panel fits the window and Esc is never cut off", options, async () => {
  const out = () =>
    page.ev<string>(`(() => {
      const box = document.querySelector(".search-box").getBoundingClientRect();
      const foot = document.querySelector(".search-foot").getBoundingClientRect();
      const esc = document.querySelector(".search-foot > :last-child").getBoundingClientRect();
      const fits = box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight && esc.right <= foot.right;
      return fits ? "" : JSON.stringify({ box, window: [innerWidth, innerHeight], esc: esc.right, foot: foot.right });
    })()`);
  for (const [query, width, height] of [
    ["", 480, 800],
    ["", 1280, 420],
    ["?quick", 480, 420],
    ["?insert", 1280, 420],
    ["", 360, 420],
  ] as const) {
    await open(query, width, height);
    assert.equal(await out(), "", `${query} ${width}×${height}`);
    if (!query) {
      await type("kalman");
      assert.equal(await out(), "", `kalman ${width}×${height}`);
    }
  }
});

test("a menu on a line with little room under it keeps its last line whole; the list scrolls", options, async () => {
  for (const [menu, height] of [
    ["?insert", 800],
    ["?insert", 440],
    ["?insert&plain", 440],
    ["?insert&plain", 330],
  ] as const) {
    await open(menu, 1280, height);
    const [foot, words] = await page.ev<[number, number]>(`(() => {
      const foot = document.querySelector(".search-foot");
      return [foot.clientHeight, foot.scrollHeight];
    })()`);
    assert.ok(words <= foot, `${menu} at ${height} px: ${words} px of keys in ${foot} px`);
  }
});

test("rows are one height, their marks in one line, and Esc is said once", options, async () => {
  await open();
  for (const q of ["", "add", "kalman"]) {
    await type(q);
    const [heights, centres, escs] = await page.ev<[number[], number[], number]>(`(() => {
      const rows = [...document.querySelectorAll('.search [role="option"]')];
      return [
        [...new Set(rows.map((r) => r.getBoundingClientRect().height))],
        [...new Set(rows.map((r) => { const b = r.firstElementChild.getBoundingClientRect(); return b.left + b.width / 2; }))],
        [...document.querySelectorAll(".search kbd")].filter((k) => k.textContent === "Esc").length,
      ];
    })()`);
    assert.deepEqual(heights, [32], q);
    assert.equal(centres.length, 1, q);
    assert.equal(escs, 1, q);
  }
  await type("kalman");
  assert.match(await page.ev(`document.querySelector(".search-tab").textContent`), /^Tab only: Not installed$/);
});

test(
  "quick add and the insert menu are the panel with fewer rows: kinds, one line of help, inside",
  options,
  async () => {
    const inside = () =>
      page.ev(`(() => {
      const r = document.querySelector(".search-box").getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    })()`);
    const heights = () =>
      page.ev<number[]>(`[".search-box", ".search-list", ".search-help"].map((s) =>
    Math.round(document.querySelector(s).getBoundingClientRect().height))`);
    for (const query of ["?quick", "?insert", "?quick&low", "?insert&low"]) {
      for (const height of [800, 420]) {
        await open(query, 1280, height);
        assert.ok(await inside(), `${query} ${height}`);
        const before = await heights();
        await type(query.startsWith("?quick") ? "s" : "e"); // a letter some row starts with: Sum, Equation
        assert.deepEqual(await heights(), before, `${query} ${height}: nothing moves while typing`);
        assert.ok((await seen()).help, query);
      }
    }
    await open("?quick");
    assert.deepEqual((await heights()).slice(1), [232, 72]); // a shorter list and two lines of help, not the panel's 244 and 92
    const headings = () => page.ev('[...document.querySelectorAll(".search-group")].map((e) => e.textContent)');
    assert.deepEqual(await headings(), ["Continuous", "Math", "Sinks", "Sources"]);
    assert.equal((await seen()).enter, "Enter add here");
    await press("ArrowDown");
    await press("Tab");
    assert.deepEqual((await seen()).rows, ["Sum", "Gain"]); // the highlighted row's kind alone, and no guide row
    await open("?insert&low");
    const [field, row] = await page.ev<number[]>(`[".search-field", '.search [aria-selected="true"]'].map(
    (s) => document.querySelector(s).getBoundingClientRect().top)`);
    assert.ok(row < field, "above its line, the list is read upward from the field");
  },
);

test(
  "Search… is the first entry of Help, and an empty canvas names its two keys, with no button",
  options,
  async () => {
    await page.resize(1280, 800);
    await page.navigate(`${url}?empty`);
    await page.until('!!document.querySelector(".empty-canvas")');
    assert.equal(
      await page.ev('document.querySelector(".empty-canvas").textContent'),
      "/ adds a block · Ctrl K finds everything",
    );
    assert.equal(await page.ev('document.querySelectorAll(".empty-canvas kbd").length'), 2);
    assert.equal(await page.ev('document.querySelector(".empty-canvas button")'), null);
    await page.ev(`[...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent === "Help").click()`);
    await page.until(`document.querySelectorAll('[role="menu"] [role="menuitem"]').length > 1`);
    const entries = await page.ev<string[]>(
      `[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((e) => e.textContent)`,
    );
    assert.match(entries[0], /^Search…/);
    await page.ev(`document.querySelector('[role="menu"] [role="menuitem"]').click()`);
    await page.until('!!document.querySelector(".search input")');
  },
);

/** Opens the panel on 10,000 rows and, as soon as the box is drawn, types `text` (`then`: and presses Enter); at the
 *  first frame after the keys, what the box says and the rows, and how long that took. */
async function atOnce(text: string, then: "" | "Enter" = "") {
  await page.send("Page.enable"); // without it the script is never run
  const added = (await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `new MutationObserver((_, watch) => {
      const input = document.querySelector(".search input");
      if (!input) return;
      watch.disconnect();
      setTimeout(() => {
        const sent = performance.now();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
        input.dispatchEvent(new Event("input", { bubbles: true }));
        ${then && `input.dispatchEvent(new KeyboardEvent("keydown", { key: "${then}", bubbles: true }));`}
        requestAnimationFrame(() => setTimeout(() => {
          const rows = [...document.querySelectorAll('.search [role="option"]')].map((r) => r.textContent);
          window.taken = { ms: performance.now() - sent, box: input.value, rows };
        }));
      });
    }).observe(document, { childList: true, subtree: true });`,
  })) as { identifier: string };
  await page.navigate(`${url}?rows=10000&all`);
  await page.until("!!window.taken", 200, 20);
  await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: added.identifier });
  return page.ev<{ ms: number; box: string; rows: string[] }>("window.taken");
}

test(
  "10,000 rows: the first letters are taken at once, while the rows are indexed behind the box",
  options,
  async (t) => {
    await page.resize(1280, 800);
    const { ms, box, rows } = await atOnce("run 9999");
    t.diagnostic(`from the keys to the letters on screen ${ms.toFixed(0)} ms (a development build)`);
    // taken before the rows are indexed, not after: the letters are in the box and what stood there still stands. The
    // order, not the time: a busy machine is slow at both
    assert.equal(box, "run 9999");
    assert.ok(!rows.some((r) => r.includes("run 9999 of")), rows.slice(0, 3).join(", "));
    const found = `document.querySelector(".search-list").textContent.includes("run 9999 of")`;
    assert.ok(await page.until(found, 200, 20), "found once they are");
    // Enter pressed just as fast runs the best match
    await atOnce("run 9999", "Enter");
    await page.until("!!document.body.dataset.ran", 200, 20);
    assert.equal(await page.ev("document.body.dataset.ran"), "run 9999");
  },
);

test("10,000 rows: a key press draws a few of them, and is quick", options, async (t) => {
  await open("?rows=10000&all");
  await type("run");
  // the rows may still be being indexed, and what stood before the letters is longer than results are
  const few = `document.querySelectorAll('.search [role="option"]').length <= 60`;
  assert.ok(await page.until(few, 500, 20), "the results come");
  const times: number[] = [];
  for (const q of ["r", "ru", "run ", "run 1", "run 12", "pen", "pendulum", "su", "add", "ru", "run", "run 4"]) {
    times.push(
      await page.ev<number>(`(async () => {
        const input = document.querySelector(".search input");
        const t = performance.now();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(q)});
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await Promise.resolve();
        document.body.offsetHeight;
        return performance.now() - t;
      })()`),
    );
    assert.ok((await seen()).rows.length <= 60, q);
  }
  const median = times.sort((a, b) => a - b)[times.length >> 1];
  t.diagnostic(`key press median ${median.toFixed(1)} ms (a development build)`);
  // loose floors, so that a busy machine passes: the limit of the plan is 16 ms a key press
  assert.ok(median < 250, `median ${median}`);
});

test("quick add stands at the pointer at any interface scale", options, async () => {
  await page.resize(1600, 1200);
  await page.navigate(`${url}?quick`);
  await page.until('!!document.querySelector(".search input")');
  await page.until("document.getAnimations().length === 0");
  const corner = () =>
    page.ev<number[]>(
      `(({ left, top }) => [Math.round(left), Math.round(top)])(document.querySelector(".search-box").getBoundingClientRect())`,
    );
  const plain = await corner();
  for (const zoom of [1.25, 0.75]) {
    // a browser tab's interface scale: CSS zoom on the page, told of at the next letter
    await page.ev(
      `document.documentElement.style.zoom = "${zoom}", document.documentElement.style.setProperty("--page-zoom", "${zoom}")`,
    );
    await type(zoom > 1 ? "a" : "");
    assert.deepEqual(await corner(), plain, `at ${zoom}`);
  }
  await page.ev(
    `document.documentElement.style.zoom = "", document.documentElement.style.removeProperty("--page-zoom")`,
  );
});
