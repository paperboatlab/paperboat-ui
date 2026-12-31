// Every window the kit draws (windows.page.tsx), with more in it than fits: at a text size of 125 % in 960 by 600, and in a
// narrow window, its corners stay round, it doesn't scroll as a whole, its keys and × are in sight, and nothing of it is
// cut. In a browser; skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { windowFaults } from "../src/window-rules.js";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 240_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("windows", { width: 960, height: 600 });
  // an app's own type on its page
  url = await page.bundle("test/windows.page.tsx", {
    body: "margin:0;font:var(--size-sm)/1.45 var(--font-sans);color:var(--text)",
  });
});
after(() => page?.close());

const open = async (width: number, height: number) => {
  await page.resize(width, height, 1);
  await page.navigate(url);
  assert.ok(await page.until("!!window.at"));
};
const show = async (name: string) => {
  await page.ev(`window.at.show(${JSON.stringify(name)})`);
  assert.ok(await page.until('!!document.querySelector(".dialog")'), `${name} opens`);
  await sleep(150);
  await page.settle();
};

for (const [say, width, height, scale] of [
  ["at a text size of 125 % in 960 by 600", 960, 600, 1.25],
  ["in a narrow window", 640, 640, 1],
] as const)
  test(`every window keeps its corners and keys, and nothing is cut, ${say}`, options, async () => {
    await open(width, height);
    await page.ev(`window.at.scale(${scale})`);
    const found: string[] = [];
    for (const name of await page.ev<string[]>("window.at.names")) {
      await show(name);
      for (const w of await page.ev<string[]>(`(${windowFaults})()`)) found.push(`${name}: ${w}`);
    }
    assert.deepEqual(found, []);
  });

// the kit's three interface sizes, and a browser's own steps between them
for (const scale of [0.75, 0.9, 1, 1.1, 1.25])
  test(
    `at ${Math.round(scale * 100)} % an explanation stands beside its name in a sheet and the big window, under it in a narrow card`,
    options,
    async () => {
      /** Whether the first explanation of the window's rows stands under its name. */
      const under = async (name: string, width: number) => {
        await open(width, 760);
        await page.ev(`window.at.scale(${scale})`);
        await show(name);
        return page.ev<boolean>(`(() => { const row = document.querySelector(".dialog .set-row .sl");
          return row.querySelector("small").getBoundingClientRect().top >=
            row.querySelector("b").getBoundingClientRect().bottom - 1; })()`);
      };
      // a tab's window wide enough for the sheet and the big window at each size, and one 640 px of the page wide
      const wide = Math.ceil(1100 * scale),
        narrow = Math.round(640 * scale);
      assert.deepEqual(
        [await under("runSettings", wide), await under("settingsRows", wide), await under("runSettings", narrow)],
        [false, false, true],
        "sheet, big window, narrow card",
      );
    },
  );

test("Make a package shows the licence's whole name", options, async () => {
  await open(960, 600);
  await show("makePackage");
  assert.deepEqual(
    await page.ev(
      `[...document.querySelectorAll(".make-licence .select-value")].map((v) => [v.textContent, v.scrollWidth <= v.clientWidth])`,
    ),
    [["CC-BY-4.0", true]],
  );
});

test(
  "the kit's finders are framed as the apps are, their key in the bar and no keys at the foot",
  options,
  async () => {
    await open(1280, 800);
    const found: unknown[] = [];
    for (const name of ["open", "save", "transfer", "settings", "help", "hubWindow", "packages", "valueTable"]) {
      await show(name);
      found.push(
        await page.ev(`((d) => [${JSON.stringify(name)}, d.classList.contains("frame"), !!d.querySelector(".dialog-actions"),
        [...d.querySelectorAll(".dialog-head .key:not(.round)")].map((k) => k.textContent).join()])(document.querySelector(".dialog"))`),
      );
    }
    assert.deepEqual(found, [
      ["open", true, false, "Open"],
      ["save", true, false, "Save"],
      ["transfer", true, false, "Export kind 0"],
      ["settings", true, false, ""],
      ["help", true, false, ""],
      ["hubWindow", true, false, ""],
      ["packages", true, false, ""],
      ["valueTable", true, false, ""],
    ]);
  },
);

test(
  "a question opens on the key that goes on, and on its safe key where the answer loses something",
  options,
  async () => {
    await open(960, 600);
    const at: Record<string, string> = {};
    for (const name of [
      "offer",
      "unsaved",
      "notAHub",
      "stopped",
      "confirm",
      "changed",
      "askOpen",
      "otherPlace",
      "accessEnded",
      "takenOut",
    ]) {
      await show(name);
      at[name] = await page.ev<string>(
        `(() => { const f = document.activeElement; return f.tagName === "BUTTON" ? f.firstChild.textContent : f.tagName; })()`,
      );
    }
    assert.deepEqual(at, {
      offer: "Install and open",
      unsaved: "Save",
      notAHub: "Make it a hub",
      stopped: "Reload",
      confirm: "Cancel", // a red key: Enter deletes nothing
      changed: "Not now",
      askOpen: "Cancel",
      otherPlace: "P", // on the words: Enter does nothing
      accessEnded: "P",
      takenOut: "P",
    });
  },
);

test("a list in a sheet scrolls by itself, its foot in sight", options, async () => {
  await open(960, 600);
  await show("trash");
  assert.deepEqual(
    await page.ev(`((card, list, foot) => [
      card.scrollHeight - card.clientHeight,
      list.scrollHeight > list.clientHeight,
      foot.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom,
    ])(...[".pb-sheet", ".trash-list", ".trash-foot"].map((s) => document.querySelector(s)))`),
    [0, true, true],
  );
});

test("Open's side comes with the picked file, and the rows stay where they are", options, async () => {
  await open(1280, 800);
  await show("open");
  assert.ok(await page.until('document.querySelectorAll(".open-tree [role=treeitem]").length > 2'));
  const at = () =>
    page.ev<{ side: number; row: number[]; window: number[] }>(
      `((box, row) => ({
        side: document.querySelector(".pb-win-side")?.offsetWidth ?? 0,
        row: [box(row).x, box(row).y],
        window: [box(document.querySelector(".dialog")).width, box(document.querySelector(".dialog")).height],
      }))((e) => e.getBoundingClientRect(), document.querySelectorAll(".open-tree [role=treeitem]")[2])`,
    );
  const before = await at();
  assert.equal(before.side, 0);
  const [x, y] = await page.ev<[number, number]>(
    `(() => { const r = document.querySelectorAll(".open-tree [role=treeitem]")[2].getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2]; })()`,
  );
  for (const type of ["mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
  assert.ok(await page.until('!!document.querySelector(".pb-win-side")'));
  await page.settle();
  assert.deepEqual(await at(), { ...before, side: 240 });
});

test("Open has room for a folder to unfold into, though the hub's are closed", options, async () => {
  await open(1280, 800);
  await show("openFolders");
  assert.ok(await page.until('document.querySelectorAll(".open-tree [role=treeitem]").length === 2'));
  assert.equal(await page.ev(`document.querySelector(".dialog").offsetHeight`), 520);
});

test("Save as has its name in a side as wide as Open's preview, its file name on one line", options, async () => {
  await open(1280, 800);
  await show("save");
  assert.deepEqual(
    await page.ev(`[
      document.querySelector(".pb-win-side").offsetWidth,
      [...document.querySelectorAll(".pb-win-side small")].map((s) => [s.textContent, s.offsetHeight < 24]),
    ]`),
    [240, [["saves as swing-up-gains.psf", true]]],
  );
});

test(
  "a Help topic is two lines, its kind at the right of its name; a long name pushes the kind down",
  options,
  async () => {
    await open(1280, 800);
    await show("help");
    assert.ok(await page.until('document.querySelectorAll(".help-list li").length > 2'));
    assert.deepEqual(
      await page.ev(`((rows) => [
      document.querySelector(".pb-win-list").offsetWidth,
      rows.map((li) => {
        const [name, kind, about] = [...li.children].map((c) => c.getBoundingClientRect());
        const under = kind.y >= name.bottom - 1;
        return [name.height < 24, under, about.y >= kind.bottom - 1, Math.round(li.getBoundingClientRect().right - kind.right)];
      }),
    ])([...document.querySelectorAll(".help-list li")].slice(0, 2))`),
      [
        280,
        [
          [true, false, true, 8],
          [true, true, true, 8],
        ],
      ],
    );
    await show("transfer");
    assert.equal(await page.ev(`document.querySelector(".pb-win-list").offsetWidth`), 250);
  },
);
