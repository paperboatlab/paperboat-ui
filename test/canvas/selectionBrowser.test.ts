import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// A selection on a real React Flow canvas (demo/select.tsx), in Chromium, light and dark, in each app's accent: each
// selected block (plate and card) takes --select-outline, a 1.5 px line in the app's accent set --select-offset off it
// (as wide as Chromium draws 1.5 px),
// an unselected one none; the selected wire is the accent at 2 px, its arrow and handles too, the other wire keeps the
// ink; the selected wire's remove key is edged in the accent. A Shift-drag draws the marquee, 1 px of --accent-select
// with --radius-sm corners, and once it ends no box is left round what it picked. A hovered plate's border is ink. SELECT_SHOTS=<dir> also saves each screenshot. Skipped where no Chromium is
// installed (CHROME names one).

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("canvas-selection", { width: 640, height: 400 });
  url = await page.bundle("demo/select.tsx");
  await page.resize(640, 400, 2); // sharper screenshots
});
after(() => page?.close());
const SHIFT = 8;
const mouse = (type: string, x: number, y: number, buttons: number) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: type === "mouseMoved" ? "none" : "left",
    buttons,
    clickCount: type === "mouseMoved" ? 0 : 1,
    modifiers: SHIFT,
  });
const click = async (x: number, y: number) => {
  for (const type of ["mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
};

type Look = {
  accent: string;
  line: string;
  ink: string;
  plates: { outline: string; offset: string }[];
  card: { outline: string; offset: string };
  wires: { stroke: string; width: string }[];
  arrow: string;
  bends: { border: string; color: string; size: number }[];
  remove: string;
  soft: string;
  radius: string;
};
const look = () =>
  page.ev<Look>(`(() => {
    const cs = (e) => getComputedStyle(e);
    const probe = document.createElement("i");
    document.querySelector(".react-flow").append(probe);
    probe.style.color = "var(--accent)";
    const accent = cs(probe).color;
    probe.style.color = "var(--line-ink)";
    const ink = cs(probe).color;
    probe.style.color = "var(--accent-select)";
    const soft = cs(probe).color;
    probe.style.borderTop = "1.5px solid";
    probe.style.borderRadius = "var(--radius-sm)";
    const line = cs(probe).borderTopWidth;
    const radius = cs(probe).borderTopLeftRadius;
    probe.remove();
    const outline = (e) => ({ outline: cs(e).outlineWidth + " " + cs(e).outlineStyle + " " + cs(e).outlineColor, offset: cs(e).outlineOffset });
    return {
      accent,
      ink,
      line,
      soft,
      radius,
      plates: [...document.querySelectorAll(".compact-block .plate")].map(outline),
      card: outline(document.querySelector(".block")),
      wires: ["a-b", "b-c"].map((id) => {
        const p = document.querySelector('[data-id="' + id + '"] .react-flow__edge-path');
        return { stroke: cs(p).stroke, width: cs(p).strokeWidth };
      }),
      arrow: cs(document.querySelector(".wire-arrow")).fill,
      bends: [...document.querySelectorAll(".wire-bend")].map((b) => ({
        border: cs(b).borderTopWidth + " " + cs(b).borderTopStyle,
        color: cs(b).borderTopColor,
        size: b.getBoundingClientRect().width,
      })),
      remove: ((r) => r && cs(r).borderTopWidth + " " + cs(r).borderTopStyle + " " + cs(r).borderTopColor)(
        document.querySelector(".wire-remove .remove"),
      ),
    };
  })()`);

for (const app of ["simplicial", "malachite", "articula", "julix"])
  test(`${app}: a selected block is outlined thin in the accent, a selected wire is the accent`, options, async () => {
    for (const theme of ["light", "dark"]) {
      await page.navigate(`${url}?theme=${theme}&app=${app}`);
      assert.ok(await page.until('document.querySelectorAll(".wire-bend").length'), "the canvas is drawn");
      await page.settle();
      const l = await look();
      const at = `${app}, ${theme}`;
      assert.notEqual(l.accent, l.ink, `${at}: the accent is not the ink`);
      const thin = `${l.line} solid ${l.accent}`;
      assert.deepEqual(
        l.plates.slice(0, 2).map((p) => p.outline),
        [thin, thin],
        `${at}: the two selected plates`,
      );
      assert.match(l.plates[2].outline, / none /, `${at}: the unselected plate has no outline`);
      assert.equal(l.plates[0].offset, "3px", `${at}: set --select-offset off the plate`);
      assert.deepEqual(l.card, { outline: thin, offset: "3px" }, `${at}: the selected card`);
      assert.deepEqual(l.wires[0], { stroke: l.accent, width: "2px" }, `${at}: the selected wire`);
      assert.deepEqual(l.wires[1], { stroke: l.ink, width: "1.2px" }, `${at}: the other wire keeps the ink`);
      assert.equal(l.arrow, l.accent, `${at}: the selected wire's arrow`);
      assert.ok(l.bends.length > 0, `${at}: the selected wire shows its handles`);
      for (const b of l.bends)
        assert.deepEqual(b, { border: `${l.line} solid`, color: l.accent, size: 7 }, `${at}: a handle`);
      assert.equal(l.remove, `${l.line} solid ${l.accent}`, `${at}: its remove key is edged in the accent`);
      page.save("SELECT_SHOTS", `select-${app}-${theme}`, await page.shot());

      // Shift-drag round the two upper-left plates, from the empty canvas: the marquee while dragging, thin and in the
      // accent; after it, no box round what it picked
      await click(620, 390); // nothing picked
      assert.ok(await page.until('!document.querySelector(".react-flow__node.selected")'), `${at}: nothing picked`);
      await page.send("Input.dispatchKeyEvent", {
        type: "rawKeyDown",
        key: "Shift",
        code: "ShiftLeft",
        windowsVirtualKeyCode: 16,
        modifiers: SHIFT,
      });
      await mouse("mousePressed", 10, 10, 1);
      for (let i = 1; i <= 8; i++) await mouse("mouseMoved", 10 + (350 * i) / 8, 10 + (205 * i) / 8, 1);
      await sleep(100);
      const marquee = await page.ev<string | null>(`(() => {
        const m = document.querySelector(".react-flow__selection");
        if (!m) return null;
        const s = getComputedStyle(m);
        return [s.borderTopWidth, s.borderTopStyle, s.borderTopColor, s.borderTopLeftRadius].join(" ");
      })()`);
      assert.equal(marquee, `1px solid ${l.soft} ${l.radius}`, `${at}: the marquee while dragging`);
      page.save("SELECT_SHOTS", `select-${app}-${theme}-marquee`, await page.shot());
      await mouse("mouseReleased", 360, 215, 0);
      await page.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "Shift",
        code: "ShiftLeft",
        windowsVirtualKeyCode: 16,
      });
      assert.ok(
        await page.until(
          `[...document.querySelectorAll(".react-flow__node.selected")].map((n) => n.dataset.id).sort().join() === "a,b"`,
        ),
        `${at}: the marquee picked the two plates`,
      );
      await page.settle();
      assert.equal(
        await page.ev('!!document.querySelector(".react-flow__selection")'),
        false,
        `${at}: no marquee after`,
      );
      const rect = await page.ev<string | null>(`(() => {
        const r = document.querySelector(".react-flow__nodesselection-rect");
        if (!r) return null;
        const s = getComputedStyle(r);
        return [s.borderTopWidth, s.backgroundColor, s.pointerEvents, s.outlineStyle].join(" ");
      })()`);
      if (rect !== null) assert.equal(rect, "0px rgba(0, 0, 0, 0) none none", `${at}: no box round the selection`);
      page.save("SELECT_SHOTS", `select-${app}-${theme}-after`, await page.shot());
    }
  });

test("a hovered plate's border is ink, not the accent", options, async () => {
  await page.navigate(`${url}?app=simplicial`);
  assert.ok(await page.until('document.querySelectorAll(".compact-block").length === 3'));
  const [x, y] = await page.ev<[number, number]>(
    `(() => { const r = document.querySelectorAll(".compact-block .plate")[2].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await page.settle();
  const [border, ink] = await page.ev<[string, string]>(`(() => {
    const p = document.querySelectorAll(".compact-block .plate")[2];
    const probe = document.createElement("i");
    p.append(probe);
    probe.style.color = "var(--line-ink)";
    const ink = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(p).borderTopColor, ink];
  })()`);
  assert.equal(border, ink);
});
