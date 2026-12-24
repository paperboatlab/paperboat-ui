import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, SHIFT } from "./browser.ts";

// No toast lies over a key of what floats over the page (toastRoom.page.tsx; simplicial#574, malachite#541): a question,
// a dialog with rows, the picture editor, the "stopped" card, the file preview, the hub's files, the Console, in windows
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
  await ev(`for (const [name, v] of [["--toast-stay", "600s"], ["--toast-stay-long", "600s"], ["--glide", "0s"]])
    document.documentElement.style.setProperty(name, v)`);
  if (what === "stopped") await ev("window.stop()");
  if (what !== "opens") assert.ok(await page.until(`!!document.querySelector("${FLOATS}")`), `${what} is open`);
}
const show = (id: number, state = "done", detail = "ghcr.io/paperboatlab/julia · 412 MB", keys = "") =>
  ev(`window.show({ id: ${id}, title: "News ${id}", detail: ${JSON.stringify(detail)}, state: "${state}",
    actions: ${keys ? `[{ label: "${keys}", run: () => window.ran.push("${keys}") }]` : "undefined"} })`);
const FLOATS = ".dialog, .pb-preview, .hub-fly, .console-window";
/** Every fault of what is on screen: a toast over what floats, past the window's edge, or whose × something covers. */
const faults = () =>
  ev<string[]>(`(() => {
    const out = [], box = [...document.querySelectorAll("${FLOATS}")].at(-1).getBoundingClientRect();
    const toasts = [...document.querySelectorAll(".toast")];
    if (!toasts.length) out.push("no toast shows");
    for (const t of toasts) {
      const r = t.getBoundingClientRect(), x = t.querySelector(".remove"), k = x.getBoundingClientRect();
      if (r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top) out.push("over it");
      if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) out.push("past the window");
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
for (const what of ["question", "rows", "picture", "stopped", "preview", "files", "console"])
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
        await ev(`(() => { const d = document.querySelector(".toast > div"); d.scrollTop = 1e6;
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
    await ev('[...document.querySelectorAll(".dialog button")].at(-1).click()');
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
  for (let i = 0; i < 6; i++) {
    seen.push(await focused());
    await page.key("Tab");
  }
  assert.deepEqual(seen, ["Save", "Cancel", "Review", "Dismiss", "Close", "Save"]);
  await page.key("Tab", SHIFT); // Save
  await page.key("Tab", SHIFT); // Close
  await page.key("Tab", SHIFT);
  assert.equal(await focused(), "Dismiss", "and back from the first");
  await page.key("Enter");
  assert.equal(await focused(), "Close", "where it was before it came to the toast");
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
