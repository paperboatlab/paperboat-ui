import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";
import { furutaLab } from "./fixtures/labHub.ts";
import type { Written } from "./graphTreeBrowser.page.tsx";

// The note graph as a tree, in a browser: what it writes and how much it draws on the made-up lab hubs, the pointer on
// its files and their links, the keys at the edges, and the glide between places and layouts.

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

test(
  "no name runs onto the dots beside it, however far the tree is once its dots can be told apart",
  options,
  async () => {
    await open();
    const { x, y } = await named("Fault detection");
    for (const zoom of [0.36, 0.42, 0.48, 0.55]) {
      await wheel(x, y, -1e5); // to the nearest, 4
      await wheel(x, y, Math.log(4 / zoom) / 0.0015);
      const all = await names(),
        dots = await b.ev<{ x: number; y: number; r: number }[]>("tree.dots");
      assert.ok(all.length > 5 && dots.length > 5, `zoom ${zoom}: ${all.length} names, ${dots.length} dots`);
      const over = all.filter((n) =>
        dots.some((d) => d.x + d.r > n.x && d.x - d.r < n.x + n.width && Math.abs(d.y - n.y) < n.size * 0.4 + d.r),
      );
      assert.deepEqual(
        over.map((n) => n.text),
        [],
        `zoom ${zoom}`,
      );
      // the names don't come and go: runs with files beside them are named at every zoom, with their number
      const runs = all.filter((n) => /^Run \d+$/.test(n.text)).length;
      assert.ok(runs > 1, `zoom ${zoom}: ${runs} runs are named`);
      b.save("GRAPH_SHOTS", `tree-zoom-${zoom}`, await b.shot());
    }
  },
);

const lab = furutaLab();
/** The names of the files linked to the one of that name (one only has it), whichever way. */
const linkedTo = (label: string) => {
  const name = new Map(lab.nodes.map((n) => [n.id, n.label])),
    { id } = lab.nodes.find((n) => n.label === label)!;
  return lab.links.flatMap((l) =>
    l.source === id ? [name.get(l.target)!] : l.target === id ? [name.get(l.source)!] : [],
  );
};
const pointAt = (x: number, y: number) =>
  b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, pointerType: "mouse" });

test(
  "pointing at a file lights its links and its chain, for a moment longer than it is pointed at",
  options,
  async () => {
    await open();
    assert.ok((await names()).every((n) => !n.dim));
    const vision = await named("Vision");
    await pointAt(vision.x + 5, vision.y);
    await atRest();
    let lit = (await names()).filter((n) => !n.dim).map((n) => n.text);
    const linked = linkedTo("Vision");
    assert.ok(lit.includes("Vision") && lit.includes("Furuta Lab"), "the file and the root");
    assert.ok(lit.length > 5, `${lit.length} names`);
    for (const text of lit)
      assert.ok([...linked, "Vision", "Furuta Lab"].includes(text), `${text} is linked to Vision`);
    assert.deepEqual(met(await names()), [], "no name stands on another");
    b.save("GRAPH_SHOTS", "tree-links", await b.shot());

    await pointAt(WIDTH - 5, HEIGHT - 5);
    await pause(150);
    assert.ok(
      (await names()).some((n) => n.dim),
      "still lit, so the pointer can go to a key at an edge",
    );
    await pause(500);
    assert.ok((await names()).every((n) => !n.dim));

    // a list that everybody links to: the names of the branches stay, and only the largest linked files get theirs
    assert.ok(linkedTo("Safety rules").length > 100);
    const rules = await named("Safety rules");
    await pointAt(rules.x + 5, rules.y);
    await atRest();
    const crowd = (await names()).filter((n) => n.text !== "Not linked");
    lit = crowd.map((n) => n.text);
    assert.ok(crowd.every((n) => !n.dim) && lit.length <= 26 + 20, `${lit.length} names`);
    for (const text of ["Pendulums", "Hydraulics", "Safety rules"]) assert.ok(lit.includes(text), `${text} is named`);
    assert.deepEqual(met(crowd), []);
    b.save("GRAPH_SHOTS", "tree-crowd", await b.shot());
  },
);

for (const motion of ["no-preference", "reduce"])
  test(`a key at an edge goes to a linked file out of view, with motion: ${motion}`, options, async () => {
    await open("", motion);
    const { x, y } = await named("Vision"),
      all = linkedTo("Vision").length;
    await wheel(x + 5, y, -1600);
    const near = await named("Vision");
    await pointAt(near.x + 5, near.y);
    await atRest();
    type Edge = { text: string; name: string; x: number; y: number };
    const keys = () =>
      b.ev<Edge[]>(
        `[...document.querySelectorAll(".note-graph-edge")].map((k) => { const r = k.getBoundingClientRect();
          return { text: k.textContent, name: k.getAttribute("aria-label"), x: r.x + r.width / 2, y: r.y + r.height / 2 }; })`,
      );
    const count = (e: Edge[]) => e.reduce((n, k) => n + parseInt(k.name, 10), 0);
    const edges = await keys(),
      up = edges.find((k) => k.text.startsWith("↑"));
    assert.ok(up, `there is a key at the top: ${edges.map((k) => k.text)}`);
    assert.match(up.text, /^↑ \d+ linked$/);
    assert.match(up.name, /^\d+ linked above$/);
    const stands = { "↑": [WIDTH / 2, 20], "↓": [WIDTH / 2, HEIGHT - 24], "←": [45, 20], "→": [WIDTH - 45, 20] };
    for (const k of edges) {
      const [left, top] = stands[k.text[0] as keyof typeof stands];
      assert.ok(Math.abs(k.x - left) < 10 && Math.abs(k.y - top) < 10, `${k.text} stands at ${k.x}, ${k.y}`);
    }
    assert.ok(count(edges) > 1 && count(edges) <= all, `${count(edges)} of ${all} links end out of view`);
    b.save("GRAPH_SHOTS", `tree-edges-${motion}`, await b.shot());

    // the links stay lit while the pointer is on the key
    await pointAt(up.x, up.y);
    await pause(600);
    assert.equal(count(await keys()), count(edges));
    await b.ev("tree.frames.length = 0");
    await b.click(up.x, up.y);
    await atRest();
    const frames = await b.ev<number[]>("tree.frames");
    if (motion === "reduce") assert.ok(frames.length <= 4, `at once: ${frames.length} frames`);
    else assert.ok(frames.length > 4 && frames.at(-1)! - frames[0] > 300, `it glides: ${frames.length} frames`);
    const middle = (await names()).filter((n) => Math.abs(n.y - HEIGHT / 2) < 2 && Math.abs(n.x - WIDTH / 2) < 30);
    assert.equal(middle.length, 1, "a file stands in the middle");
    assert.ok(linkedTo("Vision").includes(middle[0].text) && !middle[0].dim, `${middle[0].text} is linked to Vision`);

    await b.ev("document.querySelector('.note-graph-keys button').click()");
    await atRest();
    const back = await named("Vision");
    assert.ok(Math.abs(back.x - x) < 1 && Math.abs(back.y - y) < 1, "Fit shows it whole again");
    assert.deepEqual(await keys(), []);
  });

test("a right-click on a file asks for its menu, in both layouts", options, async () => {
  await open();
  const right = async (x: number, y: number) => {
    for (const type of ["mousePressed", "mouseReleased"])
      await b.send("Input.dispatchMouseEvent", { type, x, y, button: "right", clickCount: 1, pointerType: "mouse" });
  };
  const menus = () => b.ev<{ name: string; x: number; y: number }[]>("tree.menus");
  const { x, y } = await named("Hydraulics");
  await right(Math.round(x + 9), Math.round(y));
  await right(WIDTH - 5, HEIGHT - 5);
  assert.deepEqual(
    await menus(),
    [{ name: "Hydraulics", x: Math.round(x + 9), y: Math.round(y) }],
    "not on the ground",
  );
  assert.deepEqual(await b.ev("tree.opened"), []);

  await b.ev("tree.menus.length = tree.frames.length = 0; tree.layout('graph')");
  assert.ok(await b.until("tree.frames.length > 0", 200, 50));
  await atRest();
  let note = await named("Furuta Lab"); // the open note, its name under its dot
  await wheel(note.x + note.width / 2, note.y - 8, -1600); // nearer, or another dot stands over it
  note = await named("Furuta Lab");
  await right(note.x + note.width / 2, note.y - 12);
  assert.deepEqual(
    (await menus()).map((m) => m.name),
    ["Furuta Lab"],
  );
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
