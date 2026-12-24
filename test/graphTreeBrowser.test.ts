import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";
import type { Written } from "./graphTreeBrowser.page.tsx";

// The note graph as a tree, in a browser: what it writes and how much it draws on the made-up lab hubs, the pointer on
// its files, and the glide between places and layouts.

const options = { skip: NO_CHROMIUM, timeout: 120_000 };
const WIDTH = 1100,
  HEIGHT = 620;

let b: Chromium, page: string;
before(async () => {
  if (NO_CHROMIUM) return;
  b = await openChromium("graph-tree", { width: WIDTH, height: HEIGHT });
  page = await b.bundle("test/graphTreeBrowser.page.tsx", { root: "height:100vh" });
  await b.resize(WIDTH, HEIGHT);
});
after(() => b?.close());

async function open(query = "", motion = "no-preference") {
  await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: motion }] });
  await b.navigate(page + query);
  assert.ok(await b.until("document.fonts.status === 'loaded' && tree.names.length > 0"), "the tree is drawn");
  await atRest();
}
/** Waits until nothing moves any more: no frame is waited for, twice in a row. */
const atRest = async () =>
  assert.ok(
    await b.until("new Promise((r) => setTimeout(() => r(!tree.waiting && !document.querySelector('.laying')), 60))"),
    "it comes to rest",
  );
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const names = () => b.ev<Written[]>("tree.names");
const named = async (text: string) => {
  const name = (await names()).find((n) => n.text === text);
  assert.ok(name, `"${text}" is written`);
  return name;
};
/** Two names that share a place on the screen, if any do. */
const met = (all: Written[]) =>
  all.flatMap((a, i) =>
    all
      .slice(i + 1)
      .filter((b) => a.x < b.x + b.width && b.x < a.x + a.width && Math.abs(a.y - b.y) < ((a.size + b.size) / 2) * 0.95)
      .map((b) => `${a.text} / ${b.text}`),
  );
const wheel = async (x: number, y: number, deltaY: number) => {
  await b.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
  await atRest();
};

for (const [query, files, most] of [
  ["", 2226, 260],
  ["?hub=institute", 7073, 260],
] as const)
  test(`the tree shows a hub of ${files} files whole, its large branches by name`, options, async () => {
    await open(query);
    assert.match(
      await b.ev<string>("document.querySelector('canvas').getAttribute('aria-label')"),
      new RegExp(`^Lab: ${files} notes, \\d+ links, a tree from Furuta`),
    );
    const all = await names();
    assert.ok(all.length > 60, `${all.length} names`);
    for (const text of ["Pendulums", "Hydraulics", "Motor bench", "Vision", "Not linked"])
      assert.ok(
        all.some((n) => n.text === text),
        `"${text}" is written`,
      );
    assert.deepEqual(met(all), [], "no name stands on another");
    assert.ok(
      all.every((n) => n.x > 0 && n.x + n.width < WIDTH && n.y > 0 && n.y < HEIGHT),
      "the whole tree is in view",
    );
    // the time of a frame hangs on the machine; what it draws doesn't: the lines and the far dots go in few strokes
    const work = await b.ev<number>("tree.work");
    assert.ok(work < most + all.length, `a frame takes ${work} strokes, fills and texts`);
    for (const theme of ["light", "dark"]) {
      await b.ev(`document.documentElement.dataset.theme = "${theme}"`);
      await atRest();
      b.save("GRAPH_SHOTS", `tree-${files}-${theme}`, await b.shot());
    }
  });

test("a click on a file or its name opens it, and the view zooms and moves as the graph's", options, async () => {
  await open();
  const { x, y, width } = await named("Hydraulics");
  await b.click(x + width / 2, y);
  await b.click(x - 5, y);
  assert.deepEqual(await b.ev("tree.opened"), ["Hydraulics", "Hydraulics"], "by its name and by its dot");

  // the pointer's file stays under it (to the wheel's whole px, times the zoom)
  await wheel(x - 5, y, -1600);
  const near = await named("Hydraulics");
  assert.ok(Math.abs(near.y - y) < 12 && Math.abs(near.x - x) < 25, `it stays in place: ${near.x - x}, ${near.y - y}`);
  const all = await names();
  assert.deepEqual(met(all), [], "no name stands on another");
  assert.ok(Math.max(...all.map((n) => n.size)) <= 15.1, "the names keep their size on the screen");
  b.save("GRAPH_SHOTS", "tree-near", await b.shot());

  // dragged by a file or by the ground, the tree moves as one and opens nothing
  for (const from of [near, { x: WIDTH / 2, y: HEIGHT - 60 }]) {
    const was = await named("Hydraulics");
    for (const [type, dx] of [
      ["mousePressed", 0],
      ["mouseMoved", 40],
      ["mouseMoved", 80],
      ["mouseReleased", 80],
    ] as const)
      await b.send("Input.dispatchMouseEvent", {
        type,
        x: from.x + 5 + dx,
        y: from.y + dx / 2,
        button: "left",
        buttons: 1,
        pointerType: "mouse",
      });
    await atRest();
    const now = await named("Hydraulics");
    assert.deepEqual([Math.round(now.x - was.x), Math.round(now.y - was.y)], [80, 40]);
  }
  assert.equal(await b.ev("tree.opened.length"), 2);

  await b.ev("document.querySelector('.note-graph-keys button').click()");
  await atRest();
  const back = await named("Hydraulics");
  assert.ok(Math.abs(back.x - x) < 1 && Math.abs(back.y - y) < 1, "Fit shows it whole again");
});

test("the tree takes the shape of a view that changes size, with the links as they are now", options, async () => {
  try {
    await b.resize(700, 700);
    await open();
    const wanted = await names();
    await b.resize(WIDTH, HEIGHT);
    await open("?late");
    assert.ok(await b.until("tree.names.some((n) => n.text === 'Hydraulics')"), "the links came");
    await atRest();
    await b.resize(700, 700);
    await pause(200);
    await atRest();
    assert.deepEqual(await names(), wanted, "as a tree opened at that size");
  } finally {
    await b.resize(WIDTH, HEIGHT);
  }
});

for (const motion of ["no-preference", "reduce"])
  test(`another root and another layout, with motion: ${motion}`, options, async () => {
    await open("", motion);
    const label = () => b.ev<string>("document.querySelector('canvas').getAttribute('aria-label')");
    /** The frames a change takes, and how long they last, ms. */
    const change = async (js: string) => {
      await b.ev(`tree.frames.length = 0; ${js}; true`);
      assert.ok(await b.until("tree.frames.length > 0", 200, 50), "it is drawn again");
      await atRest();
      const at = await b.ev<number[]>("tree.frames");
      return { count: at.length, ms: at.at(-1)! - at[0] };
    };
    const check = (what: string, { count, ms }: { count: number; ms: number }) =>
      motion === "reduce"
        ? assert.ok(count <= 4, `${what}: ${count} frames, at once`)
        : assert.ok(count > 4 && ms > 400, `${what}: ${count} frames in ${ms.toFixed(0)} ms`);

    check("another root", await change("tree.root('Hydraulics')"));
    assert.match(await label(), /, a tree from Hydraulics$/);
    const root = await named("Hydraulics");
    assert.ok(root.size === 15 && root.x < 60 && root.y < 60, "the new root is at the top left, in the largest name");
    assert.deepEqual(met(await names()), []);

    check("to the graph", await change("tree.layout('graph')"));
    assert.match(await label(), /^Lab: 2226 notes, \d+ links$/);

    check("and back", await change("tree.layout('tree')"));
    const again = await named("Hydraulics");
    assert.ok(Math.abs(again.x - root.x) < 1 && Math.abs(again.y - root.y) < 1, "the tree is where it was");
  });
