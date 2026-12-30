import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, CTRL, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// The canvas's wires (useCanvasWires, WireEdge) on a real React Flow canvas (demo/wires.tsx), in Chromium: a press on a
// port starts a new wire also where wires end, a drop just beside a port joins it, Ctrl-drag and right-drag pull a
// branch (at a signal's output, at a physical wire's nearer port), a wire's end moves to another port or goes, the
// remove key, a drag given up, what the app is told a wire comes from, the dots where wires part, the lit wires, the
// widths though React Flow's style.css comes after the kit's, and nothing of this on a locked canvas. WIRES_SHOTS=<dir>
// also saves pictures. Skipped where no Chromium is installed
// (CHROME names one).

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("canvas-wires", { width: 720, height: 640 });
  url = await page.bundle("demo/wires.tsx");
  await page.resize(720, 640, 2);
});
after(() => page?.close());

type Point = [number, number];
const wires = () => page.ev<string[]>(`JSON.parse(document.querySelector("[data-wires]").textContent)`);
const port = (node: string, handle: string) =>
  page.ev<Point>(`(() => {
    const r = document.querySelector('.react-flow__handle[data-nodeid="${node}"][data-handleid="${handle}"]').getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  })()`);
/** A point along wire `id` as drawn, `part` of its length from its source. */
const along = (id: string, part: number) =>
  page.ev<Point>(`(() => {
    const path = document.querySelector('.react-flow__edge[data-id="${id}"] .react-flow__edge-path');
    const p = path.getPointAtLength(path.getTotalLength() * ${part}).matrixTransform(path.getScreenCTM());
    return [p.x, p.y];
  })()`);
const mouse = (type: string, [x, y]: Point, held: boolean, button: "left" | "right", modifiers = 0) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    modifiers,
    button: held || type !== "mouseMoved" ? button : "none",
    buttons: held ? (button === "left" ? 1 : 2) : 0,
    clickCount: type === "mouseMoved" ? 0 : 1,
    pointerType: "mouse",
  });
/** Press at `from`, move in steps to `to`, and (unless `keep`) let go. */
async function drag(from: Point, to: Point, { button = "left" as "left" | "right", modifiers = 0, keep = false } = {}) {
  await mouse("mouseMoved", from, false, button, modifiers);
  await mouse("mousePressed", from, true, button, modifiers);
  for (let i = 1; i <= 8; i++)
    await mouse(
      "mouseMoved",
      [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8],
      true,
      button,
      modifiers,
    );
  await page.settle();
  if (!keep) {
    await mouse("mouseReleased", to, false, button, modifiers);
    await page.settle();
  }
}
async function open(query = "", edges = 6) {
  await page.navigate(`${url}${query}`);
  await page.until(`document.querySelectorAll(".react-flow__edge").length === ${edges}`, 100);
  await page.settle();
  await sleep(150); // ports measured, wires routed round the parts
}
const dots = () =>
  page.ev<{ fill: string; x: number; y: number }[]>(
    `[...document.querySelectorAll(".wire-dot")].map((c) => ({ fill: getComputedStyle(c).fill, x: +c.getAttribute("cx"), y: +c.getAttribute("cy") }))`,
  );
const count = (selector: string) => page.ev<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
const stroke = (id: string) =>
  page.ev<{ width: string; color: string }>(`(() => {
    const s = getComputedStyle(document.querySelector('.react-flow__edge[data-id="${id}"] .react-flow__edge-path'));
    return { width: s.strokeWidth, color: s.stroke };
  })()`);

const SHARED = ["r.n|c.p", "l.p|r.n", "gnd.p|r.n"];

test("wires of one port part at dots in their ink, whichever end names the port; widths by kind", options, async () => {
  await open("?mode=loose");
  const shared = await stroke("l.p|r.n");
  assert.equal(shared.width, "1.2px", "a net-12 wire, though React Flow's 1 px rule comes after the kit's");
  const signal = await stroke("in.y|g1.u");
  assert.equal(signal.width, "1.2px");
  assert.notEqual(shared.color, signal.color, "a physical wire in its class's ink");
  // a wire to a port that is gone stays dashed red over its own ink
  const gone = await page.ev<{ color: string; dash: string; danger: string }>(`(() => {
    const path = document.querySelector('.react-flow__edge[data-id="l.p|r.n"] .react-flow__edge-path');
    const probe = document.createElement("i");
    path.closest(".react-flow").append(probe);
    probe.style.color = "var(--danger)";
    path.classList.add("wire-missing");
    const out = { color: getComputedStyle(path).stroke, dash: getComputedStyle(path).strokeDasharray, danger: getComputedStyle(probe).color };
    path.classList.remove("wire-missing");
    probe.remove();
    return out;
  })()`);
  assert.equal(gone.color, gone.danger);
  assert.notEqual(gone.dash, "none");
  const all = await dots();
  assert.ok(
    all.some((d) => d.fill === signal.color),
    "a dot where the signal's wires part",
  );
  assert.ok(
    all.some((d) => d.fill === shared.color),
    "and one where the physical port's three wires part",
  );
  // the three wires of r.n leave it as one line: they all pass the same point just off the port
  const [px, py] = await port("r", "n");
  for (const id of SHARED) {
    const near = await page.ev<boolean>(`(() => {
      const path = document.querySelector('.react-flow__edge[data-id="${id}"] .react-flow__edge-path');
      const m = path.getScreenCTM(), length = path.getTotalLength();
      for (let l = 0; l <= length; l++) {
        const p = path.getPointAtLength(l).matrixTransform(m);
        if (Math.hypot(p.x - ${px + 14}, p.y - ${py}) < 1.5) return true;
      }
      return false;
    })()`);
    assert.ok(near, `${id} leaves r.n along the shared line`);
  }
  page.save("WIRES_SHOTS", "wires-light", await page.shot());
  await open("?mode=loose&theme=dark");
  page.save("WIRES_SHOTS", "wires-dark", await page.shot());
});

test("the pointer on a port lights its wires and fades the rest", options, async () => {
  await open();
  await mouse("mouseMoved", await port("r", "n"), false, "left");
  await page.settle();
  assert.equal(await count(".react-flow__edge-path.lit"), 3);
  assert.equal(await count(".react-flow__edge-path.dim"), 3);
});

/** Which wires are lit and which faded, as one line. */
const lighting = () =>
  page.ev<string>(`[...document.querySelectorAll(".react-flow__edge[data-id]")]
    .map((e) => e.dataset.id + (e.querySelector(".react-flow__edge-path").getAttribute("class").match(/ (lit|dim)\\b/)?.[0] ?? ""))
    .join()`);

test("a part dragged keeps the same wires lit, though the pointer runs ahead of it", options, async () => {
  await open();
  const at = await page.ev<Point>(`(() => {
    const r = document.querySelector('.react-flow__node[data-id="r"] .plate').getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  })()`);
  await mouse("mouseMoved", at, false, "left");
  await page.settle();
  const hovered = await lighting();
  assert.match(hovered, / lit/);
  assert.match(hovered, / dim/);
  const faded = await count(".react-flow__edge-path.dim");
  // every change of it, however short (with none, nothing is written: a wire that doesn't change isn't drawn again)
  await page.ev(`(() => {
    window.seen = new Set();
    new MutationObserver(() => window.seen.add(document.querySelectorAll(".react-flow__edge-path.dim").length))
      .observe(document.querySelector(".react-flow__edges"), { subtree: true, attributeFilter: ["class"] });
  })()`);
  // a small move that starts the drag (the part keeps the pointer's place from there), then jumps wider than the part:
  // at each, the pointer is off it until it has followed. The drag ends clear of the edges, where React Flow would pan
  // the canvas from under the pointer
  await mouse("mousePressed", at, true, "left");
  for (const dx of [3, 90, 180, 90, 40]) await mouse("mouseMoved", [at[0] + dx, at[1] + dx / 3], true, "left");
  await page.settle();
  await mouse("mouseReleased", [at[0] + 40, at[1] + 40 / 3], false, "left");
  await page.settle();
  assert.deepEqual(
    (await page.ev<number[]>("[...window.seen]")).filter((n) => n !== faded),
    [],
    "never another number of wires faded",
  );
  assert.equal(await lighting(), hovered, "and the same ones after the part is let go");
  // a wire being pulled still lights the port it is over
  await open();
  await mouse("mouseMoved", await port("c", "n"), false, "left");
  await drag(await port("c", "n"), await port("r", "n"), { keep: true });
  assert.equal(await count(".react-flow__edge-path.lit"), 3, "r.n's three wires");
  await mouse("mouseReleased", await port("r", "n"), false, "left");
});

for (const mode of ["strict", "loose"]) {
  test(
    `${mode}: a press on a port with wires starts a new wire; a drop just beside a port joins it`,
    options,
    async () => {
      await open(`?mode=${mode}`);
      const before = await wires();
      const free = await port("c", "n");
      await drag(await port("r", "n"), [free[0] + 24, free[1] + 4], { keep: true });
      assert.ok(
        await count('.react-flow__handle[data-nodeid="c"][data-handleid="n"].wire-target'),
        "the port is raised",
      );
      await mouse("mouseReleased", [free[0] + 24, free[1] + 4], false, "left");
      await page.settle();
      const after_ = await wires();
      assert.deepEqual(after_.slice(0, before.length), before, "no wire was moved");
      assert.equal(after_.length, before.length + 1);
      assert.ok(["r.n|c.n", "c.n|r.n"].includes(after_[before.length]), after_[before.length]);
      // the port the signal's three wires leave
      await drag(await port("in", "y"), await port("g4", "u"));
      assert.ok((await wires()).includes("in.y|g4.u"));
      assert.equal((await wires()).length, before.length + 2);
    },
  );
}

test(
  "Ctrl-drag and right-drag pull a branch: from a signal's output, from a physical wire's nearer port",
  options,
  async () => {
    await open();
    const free = await port("g4", "u");
    await drag(await along("in.y|g3.u", 0.8), free, { modifiers: CTRL, keep: true });
    assert.equal(await count(".wire-branching"), 1, "the branch is drawn while it is pulled");
    page.save("WIRES_SHOTS", "branch-light", await page.shot());
    await mouse("mouseReleased", free, false, "left", CTRL);
    await page.settle();
    assert.ok((await wires()).includes("in.y|g4.u"), "out of a signal, at its output, though grabbed near the input");

    await open("?mode=loose");
    await drag(await along("r.n|c.p", 0.75), await port("l", "n"), { button: "right" });
    assert.ok((await wires()).includes("c.p|l.n"), `from the port nearer the grab: ${await wires()}`);
    await drag(await along("l.p|r.n", 0.7), await port("c", "n"), { button: "right" });
    assert.ok((await wires()).includes("r.n|c.n"), `from the shared port, grabbed beside it: ${await wires()}`);
  },
);

test(
  "a branch being pulled looks as a wire pulled from a port does, also out of the chosen wire",
  options,
  async () => {
    await open("?mode=loose&thick");
    await page.click(...(await along("gnd.p|r.n", 0.3)));
    await page.settle();
    const look = (selector: string) =>
      page.ev<{ width: string; color: string; dash: string }>(`(() => {
      const s = getComputedStyle(document.querySelector("${selector}"));
      return { width: s.strokeWidth, color: s.stroke, dash: s.strokeDasharray };
    })()`);
    const at = await along("gnd.p|r.n", 0.6);
    const to: Point = [at[0] + 90, at[1] + 70];
    await drag(at, to, { button: "right", keep: true });
    assert.deepEqual(await look(".wire-branching"), { width: "2px", color: "rgb(255, 0, 0)", dash: "4px, 3px" });
    await mouse("mouseReleased", to, false, "right");
    await page.settle();
    await drag(await port("c", "n"), to, { keep: true });
    const pulled = await look(".react-flow__connection .react-flow__edge-path");
    assert.deepEqual([pulled.width, pulled.color], ["2px", "rgb(255, 0, 0)"]);
    await mouse("mouseReleased", to, false, "left");
  },
);

test("a wire's end moves to another port, or goes when let go on none", options, async () => {
  await open();
  // a wire's end is grabbed just beside its port (SNAP.reconnect), outside the port's own square
  const [x, y] = await port("g3", "u");
  await drag([x - 24, y], await port("g4", "u"));
  let now = await wires();
  assert.ok(now.includes("in.y|g4.u") && !now.includes("in.y|g3.u"), `moved: ${now}`);
  assert.equal(now.length, 6);
  const [a, b] = await port("g2", "u");
  await drag([a - 24, b], [200, 260]);
  now = await wires();
  assert.ok(!now.includes("in.y|g2.u"), `gone: ${now}`);
  assert.equal(now.length, 5);
});

const said = () => page.ev<string>(`document.querySelector("[data-said]").textContent`);
const moves = () => page.ev<number>(`+document.querySelector("[data-wires]").dataset.moves`);
/** Just beside a port, on the wire that runs out of it: where its end is grabbed. */
const endAt = async (node: string, handle: string, dx: number): Promise<Point> => {
  const [x, y] = await port(node, handle);
  return [x + dx, y];
};
const pressEscape = async () => {
  for (const type of ["keyDown", "keyUp"])
    await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.settle();
};

test("a drag of a wire's end is given up anywhere but over the empty canvas: the wire stays", options, async () => {
  await open();
  const before = await wires();
  const unchanged = async (what: string) => {
    assert.deepEqual(await wires(), before, what);
    assert.equal(await moves(), 0, `${what}: no step`);
    assert.equal(await count(".react-flow__connection"), 0, `${what}: the drag has ended`);
  };
  const target = () => endAt("g3", "u", -24);
  // the port it came from, from either end
  await drag(await target(), [200, 260], { keep: true });
  const back = await port("g3", "u");
  await mouse("mouseMoved", back, true, "left");
  await mouse("mouseReleased", back, false, "left");
  await page.settle();
  await unchanged("back on its input");
  const output = await port("in", "y");
  await drag(await endAt("in", "y", 14), [200, 260], { keep: true });
  await mouse("mouseMoved", output, true, "left");
  await mouse("mouseReleased", output, false, "left");
  await page.settle();
  await unchanged("back on its output");
  // Escape, over the empty canvas, and over a port that would take it
  for (const over of [[200, 260] as Point, await port("g4", "u")]) {
    await drag(await target(), over, { keep: true });
    await pressEscape();
    await unchanged("Escape");
    await mouse("mouseReleased", over, false, "left");
    await page.settle();
    await unchanged("Escape, then let go");
  }
  // a port that refuses says why
  await drag(await target(), await port("g2", "u"));
  await unchanged("a port that has its wire");
  assert.equal(await said(), "already wired");
  await drag(await target(), await port("g1", "u"));
  await unchanged("another input that has its wire");
  await drag(await target(), await port("c", "n"));
  await unchanged("a pin, for a signal");
  assert.match(await said(), /joins only/);
  // the wire's other port
  await drag(await target(), await port("in", "y"));
  await unchanged("its other port");
  // off the canvas: outside the window
  await drag(await target(), [-40, 300]);
  await unchanged("outside the window");
  // and over the empty canvas it goes
  await drag(await target(), [200, 260]);
  assert.equal((await wires()).length, before.length - 1);
});

test("the app is told which wire's end is moved: an input that has that wire takes it again", options, async () => {
  await open();
  await drag(await endAt("in", "y", 14), await port("g1", "y"));
  assert.ok((await wires()).includes("g1.y|g3.u"), `${await wires()} ${await said()}`);
  assert.equal(await moves(), 1);
  // beside a port that takes it, nearer one that doesn't: that wire is moved there, and no other one made
  await open();
  const [u, y] = [await port("g4", "u"), await port("g4", "y")];
  await drag(await endAt("g3", "u", -24), [u[0] + (y[0] - u[0]) * 0.58, u[1]]);
  assert.ok((await wires()).includes("in.y|g4.u"), `${await wires()}`);
  assert.equal((await wires()).length, 6);
  assert.equal(await moves(), 1);
});

test("a branch of one element's wire is of that element, also while it is pulled", options, async () => {
  await open("?mode=loose&elements");
  const free = await port("l", "n");
  await drag(await along("gnd.p|r.n", 0.7), free, { button: "right", keep: true });
  type Told = [{ source: string; sourceHandle: string; sourceName?: string }, { branchOf?: string } | undefined];
  const [asked, why] = await page.ev<Told>("window.asked");
  assert.deepEqual(
    [asked.source, asked.sourceHandle, asked.sourceName, why?.branchOf],
    ["r", "n", "R[1]", "gnd.p|r.n"],
  );
  await mouse("mouseReleased", free, false, "right");
  await page.settle();
  const [made, from] = await page.ev<Told>("window.made");
  assert.deepEqual([made.sourceName, from?.branchOf], ["R[1]", "gnd.p|r.n"]);
});

test("no branch starts at a hidden port: a wire without a direction branches from its other one", options, async () => {
  await open("?mode=loose&heat", 7);
  const before = await wires();
  // grabbed nearer the hidden port than the other
  await drag(await along("c.heat|l.n", 0.35), await port("c", "n"), { button: "right" });
  const made = (await wires()).slice(before.length);
  assert.deepEqual(made, ["l.n|c.n"]);
});

test("a chosen wire has the accent and a remove key; a refused drop says why", options, async () => {
  await open("?mode=loose");
  const mid = await along("gnd.p|r.n", 0.3);
  await page.click(...mid);
  await page.settle();
  const chosen = await stroke("gnd.p|r.n");
  assert.equal(chosen.width, "2px");
  assert.notEqual(chosen.color, (await stroke("l.p|r.n")).color, "the accent, over the wire's own ink");
  await page.click(...(await page.middle(`document.querySelector(".wire-remove button")`)));
  await page.settle();
  assert.ok(!(await wires()).includes("gnd.p|r.n"));
  await drag(await port("r", "n"), await port("g4", "u"));
  assert.match(await page.ev<string>(`document.querySelector("[data-said]").textContent`), /joins only/);
  assert.equal((await wires()).length, 5);
});

test("a locked canvas takes no wire, no branch, no move and no remove key", options, async () => {
  await open("?locked");
  const before = await wires();
  await drag(await port("in", "y"), await port("g4", "u"));
  await drag(await along("in.y|g3.u", 0.5), await port("g4", "u"), { modifiers: CTRL });
  const [x, y] = await port("g3", "u");
  await drag([x - 24, y], await port("g4", "u"));
  await page.click(...(await along("gnd.p|r.n", 0.3)));
  await page.settle();
  assert.deepEqual(await wires(), before);
  assert.equal(await count(".wire-remove, .wire-bend"), 0);
});

// Every part of the demo but its source and gains has a heat port under it that its params leave hidden. React Flow's
// style.css, which the demo imports after the kit's, would give it the pointer back.
for (const [mode, query] of [
  ["strict", ""],
  ["loose", "?mode=loose"],
])
  test(`${mode}: a hidden port takes no wire, from two clicks or from a drag`, options, async () => {
    await open(query);
    const before = await wires();
    const [r, c, ground, free] = [
      await port("r", "heat"),
      await port("c", "heat"),
      await port("gnd", "heat"),
      await port("c", "n"),
    ];
    // far enough from the ground's own port that a drop on the hidden one isn't taken for that one
    const shown = await port("gnd", "p");
    assert.ok(Math.hypot(shown[0] - ground[0], shown[1] - ground[1]) > 40);
    await page.click(...r);
    await page.click(...c);
    await page.settle();
    assert.deepEqual(await wires(), before, "two clicks");
    await drag(free, ground);
    assert.deepEqual(await wires(), before, "a drag that ends on it");
    await drag(ground, free);
    assert.deepEqual(await wires(), before, "a drag that starts on it");
  });

test(
  "a stand-in's port and the wire to it are dashed, the other ports and the wire's casing are not",
  options,
  async () => {
    await open("?standin", 7);
    const drawn = (selector: string, property: string) =>
      page.ev<string>(`getComputedStyle(document.querySelector('${selector}')).${property}`);
    const handle = (id: string) => `.react-flow__handle[data-nodeid="knob"][data-handleid="${id}"]`;
    assert.equal(await drawn(handle("sim"), "borderTopStyle"), "dashed");
    assert.equal(await drawn(handle("y"), "borderTopStyle"), "solid");
    const wire = '.react-flow__edge[data-id="model.y|knob.sim"]';
    assert.equal(await drawn(`${wire} .react-flow__edge-path`, "strokeDasharray"), "4px, 3px");
    assert.equal(await drawn(`${wire} .wire-casing`, "strokeDasharray"), "none");
    assert.equal(
      await drawn('.react-flow__edge[data-id="in.y|g1.u"] .react-flow__edge-path', "strokeDasharray"),
      "none",
    );
  },
);

// an `opacity` of its own has the browser compose each element apart, and a large canvas fades thousands of them
test("faded wires, their casings and their dots fade by their paint", options, async () => {
  await open();
  await mouse("mouseMoved", await port("in", "y"), false, "left"); // the signal's three wires light, the others fade
  await page.settle();
  const faded = (selector: string, paint: "strokeOpacity" | "fillOpacity") =>
    page.ev<string[]>(`[...new Set([...document.querySelectorAll("${selector}.dim")].map((e) => {
      const s = getComputedStyle(e);
      return s.opacity + " " + s.${paint};
    }))]`);
  await sleep(300); // the casing's fade takes a moment
  assert.deepEqual(await faded(".react-flow__edge-path", "strokeOpacity"), ["1 0.18"]);
  assert.deepEqual(await faded(".wire-casing", "strokeOpacity"), ["1 0.18"]);
  assert.deepEqual(await faded(".wire-dot", "fillOpacity"), ["1 0.18"]);
});

// its moves are drawn in time as they are, and a picture on a layer is softer where the zoom isn't 1
test("a panned canvas of few wires stays as it is", options, async () => {
  await open();
  const at = await page.ev<Point>(`(() => {
    const r = document.querySelector(".react-flow__pane").getBoundingClientRect();
    for (let y = r.bottom - 20; y > r.y; y -= 10)
      for (let x = r.right - 20; x > r.x; x -= 10)
        if (document.elementFromPoint(x, y)?.classList.contains("react-flow__pane")) return [x, y];
  })()`);
  await drag(at, [at[0] - 40, at[1] - 20], { keep: true });
  assert.equal(
    await page.ev<string>(`getComputedStyle(document.querySelector(".react-flow__viewport")).willChange`),
    "auto",
  );
  await mouse("mouseReleased", [at[0] - 40, at[1] - 20], false, "left");
});
