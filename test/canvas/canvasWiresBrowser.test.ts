import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, CTRL, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// The canvas's wires (useCanvasWires, WireEdge) on a real React Flow canvas (demo/wires.tsx), in Chromium: a press on a
// port starts a new wire also where wires end, a drop just beside a port joins it, Ctrl-drag and right-drag pull a
// branch (at a signal's output, at a physical wire's nearer port), a wire's end moves to another port or goes, the
// remove key, the dots where wires part, the lit wires, the widths though React Flow's style.css comes after the kit's,
// and nothing of this on a locked canvas. WIRES_SHOTS=<dir> also saves pictures. Skipped where no Chromium is installed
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
async function open(query = "") {
  await page.navigate(`${url}${query}`);
  await page.until(`document.querySelectorAll(".react-flow__edge").length === 6`, 100);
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
