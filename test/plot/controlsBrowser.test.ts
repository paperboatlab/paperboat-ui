// The Board's Slider and Knob (controls.page.tsx), in Chromium: what the keys, a drag, the wheel and a double-click send,
// what a reader hears, and nothing before a run. CONTROL_SHOTS=<dir> saves the page. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

const control = (id: string) => `document.querySelector("#${id} [role=slider]")`;
const rect = (c: Chromium, element: string) =>
  c.ev<{ x: number; y: number; width: number; height: number }>(`${element}.getBoundingClientRect().toJSON()`);
const mouse = (c: Chromium, type: string, x: number, y: number, more: object = {}) =>
  c.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1, ...more });
/** A press at the first point, a move to the second, let go. */
async function drag(c: Chromium, from: [number, number], to: [number, number]) {
  await mouse(c, "mousePressed", ...from);
  await mouse(c, "mouseMoved", ...to);
  await mouse(c, "mouseReleased", ...to, { buttons: 0 });
  await c.settle();
}
const wheel = async (c: Chromium, [x, y]: [number, number], deltaY: number) => {
  await c.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
  await c.settle();
};

test("a Slider and a Knob send what is asked of them, during a run only", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const c = await openChromium("controls", { width: 760, height: 620 });
  try {
    await c.resize(760, 620);
    const url = await c.bundle("test/plot/controls.page.tsx", { head: `<meta charset="utf-8">` });
    const open = async (theme: string) => {
      await c.navigate(`${url}?theme=${theme}`);
      assert.ok(await c.until(`document.querySelectorAll(".instrument").length === 9`), "nine cards");
      await c.ev(`document.fonts.ready.then(() => 0)`);
      await c.settle();
      c.save("CONTROL_SHOTS", `controls-${theme}`, await c.shot());
    };
    await open("dark");
    await open("light");

    /** What a control sent since the last look. */
    const sent = (name: string) =>
      c.ev<number[]>(`window.sent.splice(0).filter((s) => s[0] === "${name}").map((s) => s[1])`);
    const says = (id: string) => c.ev<string>(`${control(id)}.getAttribute("aria-valuetext")`);
    const focus = (id: string) => c.ev(`${control(id)}.focus()`);
    const keys = async (...all: string[]) => {
      for (const key of all) await c.key(key);
      await c.settle();
    };

    assert.deepEqual(
      await c.ev(`["aria-label", "aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-valuetext"]
        .map((a) => ${control("slider")}.getAttribute(a))`),
      ["target", "0", "10", "7", "7 rad/s"],
    );

    // keys: an arrow a step, a Page key ten, Home and End the ends, nothing past them
    await focus("slider");
    await keys("ArrowRight", "ArrowUp", "ArrowLeft", "PageUp", "Home", "End", "ArrowRight", "PageDown");
    assert.deepEqual(await sent("target"), [7.1, 7.2, 7.1, 8.1, 0, 10, 9]);
    assert.equal(await says("slider"), "9 rad/s");
    await focus("stepped");
    await keys("ArrowUp", "PageUp", "End", "Home", "ArrowDown");
    assert.deepEqual(await sent("load"), [0.25, 0.75, 1, 0]);

    // a drag along the slider goes where the pointer is, and stays at the end once past it
    const track = await rect(c, `document.querySelector("#slider .dial-track")`);
    const at = (t: number): [number, number] => [track.x + t * track.width, track.y + 2];
    await drag(c, at(0.5), at(0.8));
    assert.deepEqual(await sent("target"), [5, 8]);
    await drag(c, at(0.8), [track.x + track.width + 200, track.y + 80]);
    assert.deepEqual(await sent("target"), [10]);
    assert.equal(await c.ev(`document.activeElement === ${control("slider")}`), true, "a press picks it");

    // a double-click: the start value
    for (const clickCount of [1, 2])
      for (const type of ["mousePressed", "mouseReleased"]) await mouse(c, type, ...at(0.2), { clickCount });
    await c.settle();
    assert.equal((await sent("target")).at(-1), 7);

    // a knob turns with the drag, up or right: 160 px is its whole range; the press alone turns nothing
    const knob = await c.middle(control("knob"));
    await drag(c, knob, [knob[0], knob[1] - 40]);
    assert.deepEqual(await sent("trim"), [1]);
    await drag(c, knob, [knob[0] + 20, knob[1]]);
    assert.deepEqual(await sent("trim"), [1.5]);

    // a finger turns it too, and neither scrolls the page nor drags the card
    await c.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const touch = (type: string, ...touchPoints: { x: number; y: number }[]) =>
      c.send("Input.dispatchTouchEvent", { type, touchPoints });
    await touch("touchStart", { x: knob[0], y: knob[1] });
    for (const up of [10, 20, 30, 40]) await touch("touchMove", { x: knob[0], y: knob[1] - up });
    await touch("touchEnd");
    await c.settle();
    assert.equal((await sent("trim")).at(-1), 2);
    assert.equal(await c.ev("scrollY"), 0);
    await c.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    assert.deepEqual(await c.ev("window.dragged"), []);

    // the wheel turns a picked control, and scrolls the page over any other
    const slider = await c.middle(control("slider"));
    await focus("slider");
    await wheel(c, slider, -100);
    await wheel(c, slider, 100);
    await wheel(c, slider, 100);
    assert.deepEqual(await sent("target"), [7.1, 7, 6.9]);
    assert.equal(await c.ev("scrollY"), 0);
    await c.ev("document.activeElement.blur()");
    await wheel(c, slider, 100);
    assert.ok(await c.until("scrollY > 0"), "the page scrolls");
    assert.deepEqual(await sent("target"), []);
    await c.ev("scrollTo(0, 0)");
    await c.settle();

    // before a run: the start value, and no pointer, key or wheel
    const still = await c.middle(`document.querySelector("#still .screen")`);
    await drag(c, still, [still[0] + 30, still[1]]);
    await focus("still");
    assert.equal(await c.ev(`document.activeElement === document.body`), true, "takes no focus");
    await keys("ArrowRight");
    const rest = await c.middle(`document.querySelector("#rest .screen")`);
    await drag(c, rest, [rest[0], rest[1] - 30]);
    assert.deepEqual(await c.ev("window.sent"), []);
    assert.deepEqual(
      await c.ev(`["still", "rest"].map((id) => document.querySelector("#" + id + " figcaption output").textContent)`),
      ["7", "1 rad/s"],
    );

    // a narrow card names both ends, its labels clear of each other and of its sides, however long the numbers are
    const labelled = async (id: string, expected: string[]) => {
      const labels = await c.ev<[string, number, number][]>(`[...document.querySelectorAll("#${id} .dial-label")]
        .map((e) => [e.textContent, e.getBoundingClientRect().left, e.getBoundingClientRect().right])`);
      const screen = await rect(c, `document.querySelector("#${id} .screen")`);
      assert.deepEqual(
        labels.map(([text]) => text),
        expected,
      );
      labels.forEach(([text, left, right], i) => {
        assert.ok(left >= (i ? labels[i - 1][2] + 4 : screen.x) && right <= screen.x + screen.width, text);
      });
    };
    await labelled("small", ["−1000", "0", "1000"]);
    await labelled("long", ["−0.00001234", "0.00001234"]);
  } finally {
    await c.close();
  }
});

// A run takes what is sent at its next step and says it after that (simplicial#1200): what it says meanwhile is older,
// and a press that counted from it sent the same value again.
test("a key held or tapped, and the wheel, move a step each time though the run answers late", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const c = await openChromium("controls-late", { width: 760, height: 620 });
  try {
    await c.resize(760, 620);
    const url = await c.bundle("test/plot/controls.page.tsx", { head: `<meta charset="utf-8">` });
    await c.navigate(`${url}?late=200`);
    assert.ok(await c.until(`document.querySelectorAll(".instrument").length === 9`), "nine cards");
    const sent = (name: string) =>
      c.ev<number[]>(`window.sent.splice(0).filter((s) => s[0] === "${name}").map((s) => s[1])`);
    const says = (id: string) => c.ev<string>(`${control(id)}.getAttribute("aria-valuetext")`);
    const focus = (id: string) => c.ev(`${control(id)}.focus()`);
    /** A key as a keyboard holds it down: again and again, 30 a second, and let go once. */
    const hold = async (key: string, code: number, times: number) => {
      const event = { key, code: key, windowsVirtualKeyCode: code };
      for (let i = 0; i < times; i++) {
        await c.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event, autoRepeat: i > 0 });
        await sleep(33);
      }
      await c.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    };
    const steps = (from: number, by: number) => Array.from({ length: 27 }, (_, i) => +(from + by * (i + 1)).toFixed(1));

    // held: a step a repeat, on a Knob and on a Slider
    await focus("gain");
    await hold("ArrowUp", 38, 27);
    assert.deepEqual(await sent("gain"), steps(4, 0.5));
    assert.equal(await says("gain"), "17.5", "what was set, though the run has not said it yet");
    await focus("slider");
    await hold("ArrowRight", 39, 27);
    assert.deepEqual(await sent("target"), steps(7, 0.1));
    assert.equal(await says("slider"), "9.7 rad/s");

    // tapped: let go between, and the next press still counts from the last
    await focus("gain");
    for (let i = 0; i < 27; i++) {
      await c.key("ArrowDown");
      await sleep(33);
    }
    assert.deepEqual(await sent("gain"), steps(17.5, -0.5));

    // the wheel, a notch at a time
    const knob = await c.middle(control("gain"));
    for (let i = 0; i < 10; i++) {
      await c.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: knob[0], y: knob[1], deltaX: 0, deltaY: -100 });
      await sleep(33);
    }
    assert.deepEqual(await sent("gain"), [4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9]);

    // once the run has said it, what it says next shows at once
    await sleep(600);
    await c.ev(`window.say.gain(12)`);
    assert.ok(await c.until(`${control("gain")}.getAttribute("aria-valuetext") === "12"`, 10, 50));

    // held, the run's own value waits; let go, it takes over though the run never says what was set
    const up = { key: "ArrowUp", code: "ArrowUp", windowsVirtualKeyCode: 38 };
    await c.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...up });
    await sleep(400);
    await c.ev(`window.say.gain(3)`);
    await sleep(2500);
    assert.equal(await says("gain"), "12.5", "a key is down");
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", ...up });
    assert.equal(await says("gain"), "12.5");
    assert.ok(await c.until(`${control("gain")}.getAttribute("aria-valuetext") === "3"`, 60, 100));

    // after the run, its value
    await focus("gain");
    await c.key("ArrowUp");
    await c.ev(`(window.say.gain(2), window.stop.gain())`);
    assert.ok(await c.until(`${control("gain")}.getAttribute("aria-valuetext") === "2"`, 10, 50));
  } finally {
    await c.close();
  }
});
