// A finder or a workbench with slots (dialogs/windowSlots.tsx, demo/windows.tsx) is laid out as the apps are: the window
// is the frame, its key stands in its bar, the corners are concentric, and it is as high as what is in it. In a browser;
// skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { windowFaults } from "../src/window-rules.js";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 240_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("framedWindow", { width: 1100, height: 760 });
  url = await page.bundle("demo/windows.tsx");
});
after(() => page?.close());

const open = async (width = 1100, height = 760) => {
  await page.resize(width, height, 1);
  await page.navigate(url);
  assert.ok(await page.until("!!window.at"));
};
const show = async (name: string) => {
  await page.ev(`window.at.show(${JSON.stringify(name)})`);
  assert.ok(await page.until('!!document.querySelector(".dialog.frame")'), `${name} opens as the frame`);
  await sleep(150);
  await page.settle();
};
const box = (selector: string) =>
  page.ev<{ x: number; y: number; width: number; height: number; right: number; bottom: number }>(
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; })()`,
  );
const focused = () =>
  page.ev<string>(
    `(() => { const f = document.activeElement; return f.getAttribute("aria-label") || f.firstChild?.textContent || f.tagName; })()`,
  );

test("its key stands in the bar before the ×, with no foot, and its corners are concentric", options, async () => {
  await open();
  await show("restore");
  assert.deepEqual(
    await page.ev(`[...document.querySelectorAll(".dialog-head button")].map((b) => b.ariaLabel || b.textContent)`),
    ["Restore this version", "Close"],
  );
  assert.equal(await page.ev(`!!document.querySelector(".dialog-actions")`), false);
  assert.equal(
    await page.ev(`document.querySelector(".pb-win-list .pb-win-note").textContent`),
    "The current version is kept; you can come back to it.",
  );
  assert.equal(await focused(), "Restore this version");
  assert.deepEqual(
    await page.ev(
      `[".dialog", ".pb-win-work", ".pb-win-work > .panel"].map((s) => getComputedStyle(document.querySelector(s)).borderTopRightRadius)`,
    ),
    ["23px", "16px", "10px"],
  );
  const [win, bay, card, head] = [
    await box(".dialog"),
    await box(".pb-win-work"),
    await box(".pb-win-work > .panel"),
    await box(".dialog-head"),
  ];
  // 1 px of edge and the frame's 7, then the bay's edge and its 5
  assert.deepEqual([win.right - bay.right, win.bottom - bay.bottom], [8, 8]);
  assert.deepEqual([bay.right - card.right, bay.bottom - card.bottom], [6, 6]);
  assert.equal(head.height, 42);
});

test(
  "a search that is alone in a card's head is that head, to its edges and corners, its ring inside",
  options,
  async () => {
    await open();
    await show("blocks");
    const [card, head, field] = [
      await box(".pb-win-work > .panel"),
      await box(".pb-win-work > .panel > .panel-head"),
      await box(".panel-head > .tk-search"),
    ];
    // only the card's own 1 px edge round it, and the line under the head
    assert.deepEqual(
      [field.x - card.x, card.right - field.right, field.y - card.y, head.bottom - field.bottom],
      [1, 1, 1, 1],
    );
    await page.ev(`document.querySelector(".panel-head > .tk-search input").focus()`);
    assert.deepEqual(
      await page.ev(`(() => { const s = getComputedStyle(document.querySelector(".panel-head > .tk-search"));
      return [s.outlineStyle, s.outlineOffset, s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomLeftRadius]; })()`),
      ["solid", "-2px", "10px", "10px", "0px"],
    );
    // the line under the head is straight from edge to edge: round bottom corners would bend its ends up
    assert.deepEqual(
      await page.ev(`(() => { const s = getComputedStyle(document.querySelector(".pb-win-work > .panel > .panel-head"));
      return [s.borderBottomLeftRadius, s.borderBottomRightRadius]; })()`),
      ["0px", "0px"],
    );
  },
);

test("a diff that is the window's card has one head, the card's, and goes to its edges", options, async () => {
  await open();
  await show("restore");
  assert.deepEqual(
    await page.ev(`((card, diff) => [
      [...card.querySelectorAll(".panel-head")].filter((h) => h.getBoundingClientRect().height).length,
      [...diff.querySelector(".pb-diff-head").children].map((c) => c.textContent || c.getAttribute("aria-label")),
      [diff.x - card.x, diff.y - card.y, card.right - diff.right],
    ])(...[".pb-win-work > .panel", ".pb-diff"].map((s) => {
      const el = document.querySelector(s), r = el.getBoundingClientRect();
      return Object.assign(el, { x: r.x, y: r.y, right: r.right });
    }))`),
    [0, ["swing-up.md", "UnifiedSplit", "29 Dec, 14:05 → Current", "+1 -1"], [1, 1, 1]],
  );
});

test("a title the bar has no room for takes a second line, and its tags go under it", options, async () => {
  const seen: unknown[] = [];
  for (const width of [1100, 640, 440]) {
    await open(width);
    await show("restore");
    seen.push(
      await page.ev(`((head, name, tag) => {
        name.textContent = "Restore the whole hub as it was on 29 December?";
        const [n, t] = [name.getBoundingClientRect(), tag.getBoundingClientRect()];
        return [
          innerWidth,
          Math.round(head.getBoundingClientRect().height) === 42 ? "42px" : "higher",
          Math.round(n.height / parseFloat(getComputedStyle(name).lineHeight)),
          name.scrollWidth <= name.clientWidth,
          t.y >= n.bottom ? "under" : "beside",
        ];
      })(...[".dialog-head", ".dialog-head h2", ".dialog-head .tag"].map((s) => document.querySelector(s)))`),
    );
  }
  assert.deepEqual(seen, [
    [1100, "42px", 1, true, "beside"],
    [640, "higher", 1, true, "under"],
    [440, "higher", 2, true, "under"],
  ]);
});

test("a finder is as high as what is in it, and keeps that height while it is searched", options, async () => {
  await open();
  await show("library");
  const at = (await box(".dialog")).height;
  assert.ok(at > 150 && at < 500, `${at} px for ten blocks`);
  await page.ev(`document.querySelector('input[aria-label="Search blocks"]').focus()`);
  for (const k of "gain") await page.key(k);
  await page.settle();
  assert.equal(await page.ev(`document.querySelectorAll(".cards button").length`), 1);
  assert.equal((await box(".dialog")).height, at);
});

test("what arrives after it opened still makes it higher", options, async () => {
  await open();
  await page.ev(`window.at.show("slow")`);
  assert.ok(await page.until('!!document.querySelector(".dialog.frame")'));
  const empty = (await box(".dialog")).height;
  assert.ok(await page.until('document.querySelectorAll(".cards button").length === 10'));
  await page.settle();
  assert.ok((await box(".dialog")).height > empty);
});

test("a long list takes the room there is and scrolls by itself", options, async () => {
  await open();
  await show("long");
  assert.equal((await box(".dialog")).height, 760 - 64);
  assert.ok(
    await page.ev(
      `(() => { const s = document.querySelector(".pb-win-scroll"); return s.scrollHeight > s.clientHeight; })()`,
    ),
  );
  assert.deepEqual(await page.ev(`(${windowFaults})()`), []);
});

test("where only a quiet key stands in the bar, the window opens on its ×", options, async () => {
  await open();
  await show("values");
  assert.equal(await focused(), "Close");
});

test("a workbench takes the app's window, its side at the right", options, async () => {
  await open();
  await show("picture");
  const [win, bay, side] = [await box(".dialog"), await box(".pb-win-work"), await box(".pb-win-side")];
  assert.ok(win.height > 600 && win.width > 1000, `${win.width} × ${win.height}`);
  assert.ok(side.x >= bay.right && side.width === 180);
});

test(
  "a sheet is one card of rows: the fields in one column and of one width, nothing of a hint cut",
  options,
  async () => {
    await open();
    await show("sheet");
    // as an app does that gives its fields a width of its own
    await page.ev(
      `document.head.appendChild(document.createElement("style")).textContent = ".dialog.dialog .set-row .well { width: 150px; flex: none; }"`,
    );
    const seen = await page.ev(`(() => {
    const rows = [...document.querySelectorAll(".dialog.frame .settings-section > .set-row")];
    const fields = rows.flatMap((r) => [...r.querySelectorAll(".sctl .well")].map((w) => w.getBoundingClientRect()));
    const boxes = rows.map((r) => r.querySelector(".sctl .well, .sctl .seg").getBoundingClientRect());
    const hints = [...document.querySelectorAll(".dialog.frame .set-row .sl small")];
    return {
      rows: rows.length,
      columns: new Set(fields.map((f) => Math.round(f.x))).size,
      widths: new Set(fields.map((f) => Math.round(f.width))).size,
      lowest: Math.round(Math.min(...rows.map((r) => r.getBoundingClientRect().height))),
      apart: Math.min(...boxes.slice(1).map((b, i) => Math.round(b.y - boxes[i].bottom))) >= 6,
      cut: hints.filter((h) => h.scrollWidth > h.clientWidth).length,
      dot: document.querySelector(".set-dot")?.getAttribute("title"),
      named: document.querySelector(".settings-section > h3").getBoundingClientRect().right <= fields[0].x,
      // a group without a name starts where the card's content does, as does a note
      unnamed: [".unnamed > .set-row", ".unnamed > .settings-note"].map((s) =>
        Math.round(
          document.querySelector(s).getBoundingClientRect().x -
            document.querySelector(".settings-section > h3").getBoundingClientRect().x,
        ),
      ),
    };
  })()`);
    assert.deepEqual(seen, {
      rows: 7,
      columns: 1,
      widths: 1,
      lowest: 32,
      apart: true,
      cut: 0,
      dot: "The station's: max",
      named: true,
      unnamed: [0, 0],
    });
    assert.equal(await page.ev(`!!document.querySelector(".dialog-actions")`), false);
  },
);

test("a group's name of two lines is set close, and the group is no higher than the name", options, async () => {
  await open();
  await show("sheet");
  const seen = await page.ev<{ lines: number; spacing: number; more: number }>(`(() => {
    const name = [...document.querySelectorAll(".dialog.frame .settings-section > h3")].find((h) => h.textContent === "Signals to record");
    const group = name.parentElement, words = document.createRange(), pad = getComputedStyle(group);
    words.selectNodeContents(name);
    const lines = [...words.getClientRects()];
    const apart = lines[lines.length - 1].y - lines[0].y;
    return {
      lines: lines.length,
      spacing: apart / parseFloat(getComputedStyle(name).fontSize),
      // beyond one row of 32 px and the name's second line
      more: Math.round(group.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom) - 32 - apart),
    };
  })()`);
  assert.equal(seen.lines, 2);
  assert.ok(seen.spacing < 1.4, `the name's lines stand ${seen.spacing} of its size apart`);
  assert.equal(seen.more, 0);
});

test("the explanations of a sheet's rows all stand beside their names, or all under them", options, async () => {
  const where = () =>
    page.ev<string[]>(
      `[...new Set([...document.querySelectorAll(".dialog.frame .set-row .sl")].map((s) =>
        s.querySelector("small").getBoundingClientRect().top >= s.querySelector("b").getBoundingClientRect().bottom - 2 ? "under" : "beside"))]`,
    );
  // 690: a card in which the row with a key before its field has less room for its words than the rows without one
  for (const [width, place] of [
    [1100, "beside"],
    [690, "under"],
    [640, "under"],
  ] as const) {
    await open(width);
    await show("sheet");
    assert.deepEqual(await where(), [place], `at ${width}`);
  }
});

test("a list's choices stand under their headings, what each is for under its name", options, async () => {
  await open();
  await show("sheet");
  await page.ev(`document.querySelector('.dialog button[aria-label="Solver"]').click()`);
  assert.ok(await page.until('!!document.querySelector(".select-menu .menu-words small")'));
  await sleep(100);
  await page.settle();
  assert.deepEqual(
    await page.ev(
      `[...document.querySelectorAll(".select-menu [role=group]")].map((g) => {
        const [name, about] = [g.querySelector(".menu-words > span"), g.querySelector(".menu-words small")];
        return [
          g.getAttribute("aria-label"),
          g.querySelector(".menu-tag")?.textContent ?? "",
          about.getBoundingClientRect().y >= name.getBoundingClientRect().bottom - 1,
          Math.round(about.getBoundingClientRect().x - name.getBoundingClientRect().x),
          about.scrollWidth <= about.clientWidth,
        ];
      })`,
    ),
    [
      ["Fixed step", "", true, 0, true],
      ["Adaptive", "recommended", true, 0, true],
    ],
  );
  // ↓ goes from choice to choice, over the headings
  await page.key("ArrowDown");
  assert.equal(
    await page.ev(`document.activeElement.querySelector(".menu-words > span").firstChild.textContent`),
    "RK45",
  );
});

for (const [say, width, height, scale] of [
  ["at a text size of 125 % in 960 by 600", 960, 600, 1.25],
  ["in a narrow window", 640, 640, 1],
] as const)
  test(`every one keeps its corners and keys, and nothing is cut, ${say}`, options, async () => {
    await open(width, height);
    await page.ev(`window.at.scale(${scale})`);
    const found: string[] = [];
    for (const name of await page.ev<string[]>("window.at.names")) {
      await show(name);
      for (const w of await page.ev<string[]>(`(${windowFaults})()`)) found.push(`${name}: ${w}`);
      if (width < 720 && (await page.ev<boolean>(`!!document.querySelector(".pb-win-list")`))) {
        const [list, bay] = [await box(".pb-win-list"), await box(".pb-win-work")];
        if (!(list.width > 500 && bay.y >= list.bottom)) found.push(`${name}: the list is not over the work`);
      }
    }
    assert.deepEqual(found, []);
  });
