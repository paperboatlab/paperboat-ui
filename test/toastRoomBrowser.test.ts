import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { toastHeight } from "../src/dialogs/giveWay.ts";
import { type Chromium, NO_CHROMIUM, openChromium, SHIFT } from "./browser.ts";

// No toast lies over a key of what floats over the page (toastRoom.page.tsx; simplicial#574, malachite#541): a question,
// a dialog with rows, the picture editor, the "stopped" card, the file preview, the hub's files, the Console, a floating
// window, in windows
// down to 480 × 400. Every toast is whole in the window and its × can be pressed, with the mouse and with Tab, and it is
// part of the dialog for a screen reader. TOAST_ROOM_SHOTS=<dir> saves the pictures.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("toast-room", { width: 1280, height: 800 });
  url = await page.bundle("test/toastRoom.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

const ev = <T>(e: string) => page.ev<T>(e);
const LONG = "OpenModelica could not translate Cart.Pendulum: the variable theta is in no equation of the model. ";
async function open(what: string, width: number, height: number, more = "") {
  await page.resize(width, height);
  await page.navigate(`${url}?what=${what}${more}`);
  await page.until("window.show");
  // every font before anything is measured: one comes when its first words do (swap), with other line heights than the
  // one shown until then, so on a busy computer a toast measured before and after it came grew by a few pixels
  await ev("Promise.allSettled([...document.fonts].map((f) => f.load())).then(() => true)");
  await ev(`for (const [name, v] of [["--toast-stay", "600s"], ["--toast-stay-long", "600s"], ["--glide", "0s"]])
    document.documentElement.style.setProperty(name, v)`);
  if (what === "stopped") await ev("window.stop()");
  if (what !== "opens") assert.ok(await page.until(`!!document.querySelector("${FLOATS}")`), `${what} is open`);
}
const show = (id: number, state = "done", detail = "ghcr.io/paperboatlab/julia · 412 MB", keys = "") =>
  ev(`window.show({ id: ${id}, title: "News ${id}", detail: ${JSON.stringify(detail)}, state: "${state}",
    actions: ${keys ? `[{ label: "${keys}", run: () => window.ran.push("${keys}") }]` : "undefined"} })`);
const FLOATS = ".dialog, .pb-preview, .hub-fly, .console-window, .pb-float";
/** Every fault of what is on screen: a toast over what floats, past the window's edge, or whose × something covers. */
const faults = () =>
  ev<string[]>(`(() => {
    const out = [], box = [...document.querySelectorAll("${FLOATS}")].at(-1)?.getBoundingClientRect() ?? { left: 1e9, height: 1e9 };
    const toasts = [...document.querySelectorAll(".toast")];
    if (!toasts.length) out.push("no toast shows");
    for (const t of toasts) {
      const r = t.getBoundingClientRect(), x = t.querySelector(".remove"), k = x.getBoundingClientRect();
      if (r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top) out.push("over it");
      if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) out.push("past the window");
      for (const e of t.querySelectorAll(".toast-text, .toast-more, .toast-acts, .toast-acts button, .remove")) {
        const w = e.getBoundingClientRect();
        if (w.top < r.top || w.bottom > r.bottom || w.left < r.left || w.right > r.right) out.push(e.className + " out of the box");
      }
      if (!x.contains(document.elementFromPoint(k.x + k.width / 2, k.y + k.height / 2))) out.push("its × is covered");
    }
    if (box.height < 100) out.push("what floats is " + box.height + " px high");
    return out;
  })()`);
const shown = () => ev<number>('document.querySelectorAll(".toast").length');

const SIZES = [
  [1280, 800],
  [1024, 768],
  [800, 600],
  [640, 480],
  [480, 400],
] as const;
for (const what of ["question", "rows", "picture", "stopped", "preview", "files", "console", "float"])
  test(`no toast over a key, in any window: ${what}`, options, async () => {
    await open(what, 1280, 800);
    await show(1, "failed", "no network");
    for (const three of [false, true]) {
      if (three) {
        await show(2);
        await show(3, "warning", LONG.repeat(6), "Review");
      }
      for (const [width, height] of SIZES) {
        await page.resize(width, height);
        await page.settle();
        assert.deepEqual(await faults(), [], `${width} × ${height}, ${three ? "three toasts" : "one"}`);
      }
    }
  });

test("at another interface scale, and with one long failure, too", options, async () => {
  for (const what of ["question", "rows"])
    for (const scale of [0.75, 1.25]) {
      await open(what, 640, 480, `&scale=${scale}`);
      await show(1, "failed", LONG.repeat(6));
      await page.settle();
      assert.deepEqual(await faults(), [], `${what} at ${scale}`);
      // its words are cut nowhere: they scroll
      assert.ok(
        await ev(`(() => { const d = document.querySelector(".toast-text"); d.scrollTop = 1e6;
          return d.querySelector("small").getBoundingClientRect().bottom <= d.getBoundingClientRect().bottom + 1; })()`),
      );
    }
});

const box = (sel: string) =>
  ev<{ top: number; bottom: number }>(
    `(({ top, bottom }) => ({ top, bottom }))(document.querySelector("${sel}").getBoundingClientRect())`,
  );
const close = () => ev('document.querySelector(".toast .remove").click()');

test("a dialog's rows stay where they are as a toast comes, and it has its height back after", options, async () => {
  await open("rows", 800, 600);
  const was = await box(".dialog"),
    row = await box(".dialog p");
  await show(1);
  await page.settle();
  const now = await box(".dialog");
  assert.equal(now.top, was.top, "its head too");
  assert.deepEqual(await box(".dialog p"), row);
  assert.ok(now.bottom < was.bottom, "its foot came up");
  await close();
  assert.ok(await page.until('!document.querySelector(".toast")'));
  assert.deepEqual(await box(".dialog"), was);
});

test("a floating window held by its foot comes up as a toast comes, and stands as before after", options, async () => {
  await open("float", 800, 600);
  await ev("localStorage.clear()");
  const was = await box(".pb-float");
  await show(1);
  await page.settle();
  const now = await box(".pb-float");
  assert.equal(now.top, was.top, "its head stays");
  assert.ok(now.bottom < was.bottom, "its foot came up");
  await close();
  assert.ok(await page.until('!document.querySelector(".toast")'));
  assert.deepEqual(await box(".pb-float"), was);
  // moved while a toast is up, it stays where the person left it
  await show(2);
  await page.settle();
  await ev(`document.querySelector(".pb-float-head").focus()`);
  await page.key("ArrowLeft");
  await page.settle();
  const moved = await box(".pb-float");
  await close();
  assert.ok(await page.until('!document.querySelector(".toast")'));
  await page.settle();
  assert.deepEqual(await box(".pb-float"), moved, "nothing the toasts' way had set comes back over where it was put");
  // and it can be sized to all of a larger window
  await page.resize(800, 900);
  await page.settle();
  await ev(`document.querySelector(".pb-float-edge.se").focus()`);
  for (let i = 0; i < 20; i++) await page.key("ArrowDown");
  await page.settle();
  assert.equal((await box(".pb-float")).bottom, 886);
  await ev("localStorage.clear()");
});

test("as a dialog opens, the toasts with no room beside it wait, and come back after it", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open("opens", 480, 400, `&theme=${theme}`);
    for (const id of [1, 2, 3]) await show(id, id === 1 ? "failed" : "done");
    await page.settle();
    assert.equal(await shown(), 3);
    await ev('document.querySelector("main button").click()');
    await page.until('!!document.querySelector(".dialog")');
    assert.equal(await shown(), 1, "one always shows");
    page.save("TOAST_ROOM_SHOTS", `question-${theme}`, await page.shot());
    await ev('document.querySelector(".dialog-actions button").click()'); // Cancel
    assert.ok(await page.until('document.querySelectorAll(".toast").length === 3'));
  }
});

const focused = () =>
  ev<string>('document.activeElement.getAttribute("aria-label") ?? document.activeElement.textContent');
test("from a dialog's last key Tab goes on to the toast's, and closing it gives the focus back", options, async () => {
  await open("question", 1280, 800);
  await show(1, "warning", "a line", "Review");
  await page.settle();
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    seen.push(await focused());
    await page.key("Tab");
  }
  assert.deepEqual(seen, ["Save", "Review", "Dismiss", "Cancel"]); // Save: the last key, where a question opens
  await page.key("Tab", SHIFT); // Cancel
  await page.key("Tab", SHIFT);
  assert.equal(await focused(), "Dismiss", "and back from the first");
  await page.key("Enter");
  assert.equal(await focused(), "Cancel", "where it was before it came to the toast");
  assert.ok(await page.until('!document.querySelector(".toast")'));
});

test("a screen reader finds the toast in the dialog over the page", options, async () => {
  await open("question", 1280, 800);
  await show(1, "failed", "no network");
  await page.settle();
  type Node = {
    nodeId: string;
    parentId?: string;
    ignored: boolean;
    role?: { value: string };
    name?: { value: string };
  };
  const { nodes }: { nodes: Node[] } = await page.send("Accessibility.getFullAXTree");
  const up = (n: Node | undefined): string[] =>
    n ? [...(n.role ? [n.role.value] : []), ...up(nodes.find((p) => p.nodeId === n.parentId))] : [];
  const dismiss = nodes.find((n) => n.role?.value === "button" && n.name?.value === "Dismiss");
  assert.ok(up(dismiss).includes("alert") && up(dismiss).includes("dialog"), up(dismiss).join(" < "));
});

test("a window that stopped lets a toast be closed, and still runs none of its keys", options, async () => {
  await open("stopped", 480, 400);
  await show(1, "working", "a line", "Undo");
  await page.settle();
  await page.click(...(await page.middle('document.querySelector(".toast-acts button")')));
  assert.deepEqual(await ev("window.ran"), []);
  const seen = [await focused()];
  await page.key("Tab");
  seen.push(await focused());
  await page.key("Tab");
  assert.deepEqual([...seen, await focused()], ["Reload", "Dismiss", "Reload"], "Tab passes the key that runs nothing");
  await page.click(...(await page.middle('document.querySelector(".toast .remove")')));
  assert.ok(await page.until('!document.querySelector(".toast")'), "closed");
});

// ── words that need more than the box has (malachite#694) ──

const KEYS = ["Details", "Show in Packages", "Save as .pbpkg…"];
/** What `julia` says of a package that doesn't compile, and words with nowhere to break. */
const WORDS = {
  lines: `rig-tools 0.1.0 was not installed (exit 1):\nERROR: The following 1 direct dependency failed to precompile:\n\nRigTools\n\n${"  @ RigTools/src/RigTools.jl:3 in expression starting at RigTools/src/RigTools.jl:3\n".repeat(8)}`,
  word: "x".repeat(900),
  path: `/home/ada/${"furuta-lab/packages/".repeat(30)}rig-tools`,
};
const long = (id: number, title: string, detail: string, keys = KEYS) =>
  ev(`window.show({ id: ${id}, title: ${JSON.stringify(title)}, detail: ${JSON.stringify(detail)}, state: "failed",
    help: "https://example.org", actions: ${JSON.stringify(keys)}.map((label) => ({ label, run: () => {} })) })`);
/** What of the toasts on screen can't be read or pressed: their last words are scrolled to, their keys are in view. */
const lost = () =>
  ev<string[]>(`[...document.querySelectorAll(".toast")].flatMap((t) => {
    const text = t.querySelector(".toast-text"), out = [];
    for (const k of t.querySelectorAll("button, a")) {
      const r = k.getBoundingClientRect();
      if (!k.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(k.textContent + " is out of view");
    }
    text.scrollTop = 1e6;
    if (text.lastElementChild.getBoundingClientRect().bottom > text.getBoundingClientRect().bottom + 1) out.push("its last words");
    if (text.scrollWidth > text.clientWidth) out.push("wider than its box");
    text.scrollTop = 0;
    return out;
  })`);
const heights = () =>
  ev<number[]>('[...document.querySelectorAll(".toast")].map((t) => t.getBoundingClientRect().height)');

for (const [kind, words] of Object.entries(WORDS))
  test(`its words stay in its box, whatever they are: ${kind}`, options, async () => {
    for (const what of ["opens", "question", "rows"]) {
      await open(what, 1280, 800);
      for (const title of ["rig-tools 0.1.0 made", words]) {
        await long(1, title, words);
        for (const [width, height] of SIZES) {
          await page.resize(width, height);
          await page.settle();
          const at = `${what}, ${width} × ${height}, ${title === words ? "its title too" : "its detail"}`;
          assert.deepEqual([await faults(), await lost()], [[], []], at);
          assert.ok((await heights())[0] <= height * 0.4 + 1, at);
        }
      }
    }
  });

test(
  "a toast is as high as its words while there is room, and long ones share it, under the bar",
  options,
  async () => {
    await open("opens", 1280, 800);
    const four = Array.from({ length: 4 }, (_, i) => `line ${i + 1}`).join("\n");
    await long(1, "Four lines", four, ["Details"]);
    assert.ok(
      await ev(
        '(({ scrollHeight, clientHeight }) => scrollHeight === clientHeight)(document.querySelector(".toast-text"))',
      ),
      "four lines scroll nowhere",
    );
    const short = (await heights())[0];
    await long(2, "One", WORDS.lines);
    assert.deepEqual((await heights())[0], short);
    assert.ok((await heights())[1] <= 320 && (await heights())[1] > 250, "40 % of the window at most");
    await long(3, "Two", WORDS.lines);
    await long(4, "Three", WORDS.lines);
    await page.settle();
    const [first, ...rest] = await heights();
    assert.equal(first, short, "the short one is as it was");
    assert.ok(Math.max(...rest) - Math.min(...rest) <= 1, "the long ones are alike");
    const top = await ev<number>('document.querySelector(".toast").getBoundingClientRect().top');
    assert.ok(top >= 56 && top < 62, `they end under the bar (${top})`);
    assert.deepEqual([await faults(), await lost()], [[], []]);
  },
);

test(
  "a dialog gives way to a long toast's first lines and keys, no more, and one beside it to none",
  options,
  async () => {
    await open("rows", 800, 600);
    const was = await box(".dialog");
    await long(1, "rig-tools 0.1.0 made", WORDS.lines, ["Details"]);
    await page.settle();
    assert.ok((await heights())[0] <= 120);
    assert.ok((await box(".dialog")).bottom >= 600 - 14 - 120 - 10 - 1, "as high as the toast leaves it");
    assert.equal((await box(".dialog")).top, was.top);
    assert.deepEqual([await faults(), await lost()], [[], []]);
    // a question has room under it: the toast takes that, and the question stays where it is
    await open("question", 800, 600);
    const asked = await box(".dialog");
    await long(1, "rig-tools 0.1.0 made", WORDS.lines, ["Details"]);
    await page.settle();
    assert.deepEqual(await box(".dialog"), asked);
    assert.ok((await heights())[0] > 120);
    await page.resize(1280, 800); // beside it
    await page.settle();
    assert.ok((await heights())[0] > 250);
  },
);

test("how high a toast may be: the room it has, shared by the long ones, and never over 40 % of the window", () => {
  assert.equal(toastHeight([64], 700, 320), 320); // no limit but the greatest
  assert.equal(toastHeight([900], 200, 320), 200);
  assert.equal(toastHeight([900, 900], 210, 320), 100); // 10 between them
  assert.equal(toastHeight([60, 900, 900], 500, 320), 210);
  assert.equal(toastHeight([900, 60], 700, 320), 320);
});
