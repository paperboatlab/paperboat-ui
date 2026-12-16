import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// Joined rows in Chromium (fileTreeJoined.page.tsx, paperboat-ui#476), with real mouse drags: each name of `a/b` is hit
// where it is drawn, in a narrow panel with its names cut too; a drop on a name goes there and marks only it, a drag
// from a name takes that folder, files from outside land in the name under them, the menu and ← → mark theirs, and the
// row comes apart and joins again. FILES_SHOTS=<dir> saves the screenshots, light and dark, at 240 and 180 px.
// Skipped where no Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("file-tree-joined", { width: 300, height: 540 });
  url = await page.bundle("test/fileTreeJoined.page.tsx");
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const open = async (theme = "light", width = 240) => {
  await page.navigate(`${url}?theme=${theme}&width=${width}`);
  await ev("(localStorage.clear(), true)");
  await page.until('document.querySelectorAll("[role=treeitem]").length');
  await ev("document.fonts.ready.then(() => true)");
  await sleep(250);
};
const told = () => ev<string[]>("window.told.splice(0)");
const name = (p: string) => `[data-folder="${p}"]`;
const row = (p: string) => `[role=treeitem][data-path="${p}"]`;
type Point = { x: number; y: number };
const centre = (selector: string) =>
  ev<Point>(`(() => {
    const r = document.querySelector('${selector}').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
const marks = () =>
  ev<string[]>(`[
    ...[...document.querySelectorAll(".file-row.drop-target")].map((r) => "row " + r.dataset.path),
    ...[...document.querySelectorAll(".pb-join-name.drop-target")].map((n) => "name " + n.dataset.folder),
  ]`);
const mouse = (type: string, at: Point, more = {}) =>
  page.send("Input.dispatchMouseEvent", { type, ...at, button: "left", buttons: 1, clickCount: 1, ...more });
/** A real drag from `from` to over `to`, held there; `release` drops. */
const drag = async (from: string, to: string) => {
  const a = await centre(from),
    b = await centre(to);
  await mouse("mousePressed", a);
  for (let i = 1; i <= 6; i++) {
    await mouse("mouseMoved", { x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6 });
    await sleep(30);
  }
  for (let i = 0; i < 4; i++) {
    await mouse("mouseMoved", { x: b.x + (i % 2), y: b.y });
    await sleep(60);
  }
  return {
    release: async () => {
      await mouse("mouseReleased", b, { buttons: 0 });
      await sleep(250);
    },
  };
};
const shot = async (file: string) => page.save("FILES_SHOTS", file, await page.shot());
/** The names of each joined row, and whether each is hit at its own centre and the row holds them all. */
const hits = () =>
  ev<{ row: string; names: string[]; hit: boolean; fits: boolean }[]>(`
    [...document.querySelectorAll(".pb-join")].map((nm) => {
      const names = [...nm.querySelectorAll(".pb-join-name")];
      return {
        row: nm.closest("[role=treeitem]").dataset.path,
        names: names.map((n) => n.textContent),
        hit: names.every((n) => {
          const r = n.getBoundingClientRect();
          return [r.top - nm.closest("[role=treeitem]").getBoundingClientRect().top < 2, ...[0.15, 0.85].map((f) =>
            document.elementFromPoint(r.left + r.width / 2, r.top + r.height * f)?.closest("[data-folder]") === n)].every(Boolean);
        }),
        fits: nm.scrollWidth <= nm.clientWidth,
      };
    })`);

test("a screen reader reads a joined row's name in one piece", options, async () => {
  await open();
  const tree = await page.send("Accessibility.getFullAXTree");
  const names = (tree.nodes as { role?: { value: string }; name?: { value: string } }[])
    .filter((n) => n.role?.value === "treeitem")
    .map((n) => n.name?.value.trim());
  assert.ok(names.includes("projects/pump-rig"), names.join(" | "));
  assert.ok(names.includes("reports/2026/quarter-four"), names.join(" | "));
});

test(
  "each name is hit the row's height where it is drawn, whole when it fits, cut in a narrow panel",
  options,
  async () => {
    for (const width of [240, 180]) {
      await open("light", width);
      const found = await hits();
      assert.deepEqual(
        found.map((f) => [f.row, f.hit, f.fits, f.names.length]),
        [
          ["projects/pump-rig", true, true, 2],
          ["reports/2026/quarter-four", true, true, 3],
          ["thermocouple-calibration/overnight-raw-measurements", true, true, 2],
        ],
        `${width} px: ${JSON.stringify(found)}`,
      );
      if (width === 240) assert.deepEqual(found[0].names, ["projects", "pump-rig"], "names that fit are whole");
      assert.match(found[2].names.join(), /…/, "long ones are cut, each of them");
      const label = await ev<string>(
        `document.querySelector('${row("thermocouple-calibration/overnight-raw-measurements")} .nm').getAttribute("aria-label")`,
      );
      assert.equal(label, "thermocouple-calibration/overnight-raw-measurements", "a screen reader reads them whole");
    }
  },
);

for (const theme of ["light", "dark"]) {
  test(
    `${theme}: a real drag onto a name marks it alone and drops there; from a name, that folder goes`,
    options,
    async () => {
      await open(theme);
      let held = await drag(row("notes.md"), name("reports/2026"));
      assert.deepEqual(await marks(), ["name reports/2026"]);
      // the mark is a box, not a color alone
      assert.match(
        await ev<string>(`getComputedStyle(document.querySelector('${name("reports/2026")} .pb-join-text')).boxShadow`),
        /inset/,
      );
      await shot(`drop-on-middle-name-${theme}`);
      await held.release();
      assert.deepEqual(await told(), ["Moved notes.md to reports/2026/notes.md"]);
      // reports/2026 holds two now: it is a row of its own, open, and quarter-four as it was
      assert.deepEqual(
        await ev<string[]>(
          `[...document.querySelectorAll("[role=treeitem]")].map((r) => r.dataset.path).filter((p) => p.startsWith("reports"))`,
        ),
        ["reports/2026", "reports/2026/quarter-four", "reports/2026/quarter-four/summary.md", "reports/2026/notes.md"],
      );
      await shot(`come-apart-${theme}`);

      held = await drag(row("todo.md"), name("projects"));
      assert.deepEqual(await marks(), ["name projects"]);
      await shot(`drop-on-first-name-${theme}`);
      await held.release();
      await told();

      await open(theme);
      held = await drag(row("todo.md"), name("projects/pump-rig"));
      assert.deepEqual(await marks(), ["row projects/pump-rig", "name projects/pump-rig"]);
      await shot(`drop-on-last-name-${theme}`);
      await held.release();
      assert.deepEqual(await told(), ["Moved todo.md to projects/pump-rig/todo.md"]);

      await open(theme);
      // where it already is: no mark, and nothing moves
      held = await drag(name("projects/pump-rig"), name("projects"));
      assert.deepEqual(await marks(), []);
      await held.release();
      assert.deepEqual(await told(), []);
      held = await drag(name("reports/2026"), row("notes.md"));
      await held.release();
      assert.deepEqual(await told(), ["Moved reports/2026 to 2026"]);
    },
  );

  test(`${theme}: files from outside land in the name under them`, options, async () => {
    await open(theme);
    const file = join(page.dir, "dropped.csv");
    writeFileSync(file, "a,b\n");
    const at = await centre(name("reports"));
    const send = (type: string) =>
      page.send("Input.dispatchDragEvent", { type, ...at, data: { items: [], files: [file], dragOperationsMask: 1 } });
    await send("dragEnter");
    await send("dragOver");
    await sleep(100);
    assert.deepEqual(await marks(), ["name reports"]);
    await shot(`outside-files-${theme}`);
    await send("drop");
    await sleep(250);
    assert.deepEqual(await told(), ["Added dropped.csv to reports"]);
  });

  test(`${theme}: a right click on a name opens its menu; ← → ring the name the keys act on`, options, async () => {
    await open(theme);
    const at = await centre(name("projects"));
    await mouse("mousePressed", at, { button: "right", buttons: 2 });
    await mouse("mouseReleased", at, { button: "right", buttons: 0 });
    await page.until('!!document.querySelector(".file-menu [role=menuitem]")');
    assert.equal(await ev(`document.querySelector(".pb-join-name.menu-for").dataset.folder`), "projects");
    await shot(`menu-on-first-name-${theme}`);
    await page.key("Escape");
    await ev(`(document.querySelector('${row("notes.md")}').focus(), true)`);
    // real keys, so the row is focus-visible: down to the joined row's last name, then left
    await page.key("ArrowUp");
    for (let i = 0; i < 8; i++) {
      if ((await ev("document.activeElement.dataset.path")) === "reports/2026/quarter-four") break;
      await page.key("ArrowUp");
    }
    const ringed = () =>
      ev<string[]>(`[...document.querySelectorAll(".pb-join-text")]
        .filter((t) => getComputedStyle(t).outlineStyle === "solid").map((t) => t.parentElement.dataset.folder)`);
    assert.deepEqual(await ringed(), ["reports/2026/quarter-four"]);
    await page.key("ArrowLeft");
    assert.deepEqual(await ringed(), ["reports/2026"]);
    assert.equal(
      await ev(`document.querySelector(".pb-files-said").textContent`),
      "2026, folder 2 of 3 in reports/2026/quarter-four",
    );
    await shot(`keys-middle-name-${theme}`);
    await page.key("F2");
    assert.deepEqual(await told(), ["Rename reports/2026"]);
  });
}

test("a narrow panel's cut names, to drop on", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(theme, 180);
    const held = await drag(row("notes.md"), name("thermocouple-calibration"));
    assert.deepEqual(await marks(), ["name thermocouple-calibration"]);
    await shot(`narrow-drop-${theme}`);
    await held.release();
    assert.deepEqual(await told(), ["Moved notes.md to thermocouple-calibration/notes.md"]);
  }
});
