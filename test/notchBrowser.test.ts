import assert from "node:assert/strict";
import { test } from "node:test";
import { CTRL, NO_CHROMIUM, openChromium, SHIFT, sleep } from "./browser.ts";

test("the notch at rest grows with its key's words and shrinks back", { skip: NO_CHROMIUM }, async () => {
  const page = await openChromium("notch-peek", { width: 700, height: 420 });
  try {
    await page.resize(700, 420);
    await page.navigate(await page.bundle("test/notchPeek.page.tsx"));
    // the resting shape as drawn (the outline runs a fillet past it each side), and the key in it
    const measure = async (text: string) => {
      await page.ev(`window.say(${JSON.stringify(text)})`);
      await page.until(`document.querySelector(".notch-peek")?.textContent === ${JSON.stringify(text)}`);
      await page.settle();
      return page.ev<{ shape: number[]; key: number[]; drawn: number }>(`(() => {
        const sides = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; };
        return {
          shape: sides(document.querySelector(".notch-peek")),
          key: sides(document.querySelector(".notch-key")),
          drawn: document.querySelector(".notch-edge").getBBox().width,
        };
      })()`);
    };
    const short = await measure("balanced");
    assert.equal(short.shape[1] - short.shape[0], 132);
    for (const text of ["text doesn't parse", "Re-simulate · 3 parameters changed", "balanced"]) {
      const { shape, key, drawn } = await measure(text);
      assert.ok(key[0] >= shape[0] + 12 && key[1] <= shape[1] - 12, `${text}: ${key} inside ${shape}`);
      assert.ok(Math.abs(drawn - (shape[1] - shape[0]) - 16) < 1.5, `${text}: the outline is as wide, ${drawn}`);
    }
    assert.equal((await measure("balanced")).drawn, short.drawn);
  } finally {
    await page.close();
  }
});

test("somebody else's run: their disc rides the line's head, and only the disc takes their colour", {
  skip: NO_CHROMIUM,
}, async () => {
  const page = await openChromium("notch-rider", { width: 500, height: 320 });
  try {
    await page.navigate(await page.bundle("test/notchRider.page.tsx"));
    await page.until(`!!document.querySelector(".pb-notch-head .pb-person")`);
    await page.settle();
    const seen = await page.ev<{
      disc: number[];
      head: number[];
      colours: string[];
      said: string;
      widths: number[];
    }>(`(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const fill = (s) => getComputedStyle(document.querySelector(s)).backgroundColor;
      const disc = box(".pb-notch-head .pb-person"), line = box(".pb-notch-rider.owned .line");
      return {
        disc: [disc.left + disc.width / 2, disc.top + disc.height / 2],
        head: [line.left + line.width * 0.4, line.top + line.height / 2],
        colours: [fill(".pb-notch-head .pb-person"), fill(".mine i"), fill(".pb-notch-rider.owned i"), fill(".notch-key .notch-grab > i")],
        said: document.querySelector(".pb-notch-head .pb-person").getAttribute("aria-label"),
        widths: [line.width, box(".mine .line").width],
      };
    })()`);
    assert.ok(
      Math.abs(seen.disc[0] - seen.head[0]) < 1 && Math.abs(seen.disc[1] - seen.head[1]) < 1,
      `${seen.disc} at ${seen.head}`,
    );
    const [theirs, accent, line, grabber] = seen.colours;
    assert.notEqual(theirs, accent);
    assert.equal(line, accent);
    assert.equal(grabber, accent);
    assert.equal(seen.said, "Ada’s run");
    assert.deepEqual(seen.widths, [200, 200]);
  } finally {
    await page.close();
  }
});

test("the focus gone back with Shift+Tab before a late frame stays there, not pulled into the notch", {
  skip: NO_CHROMIUM,
}, async () => {
  const page = await openChromium("notch-focus", { width: 500, height: 320 });
  try {
    await page.navigate(await page.bundle("test/notchFocus.page.tsx"));
    await page.until(`!!document.querySelector(".notch-peek")`);
    await page.settle();
    // frames come late, as on a busy machine
    await page.ev(`(() => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => setTimeout(() => frame(f), 200);
    })()`);
    const focused = () => page.ev<string>("document.activeElement.id || document.activeElement.className");
    await page.ev(`document.getElementById("before").focus()`);
    await page.key("Tab");
    assert.equal(await focused(), "notch-peek");
    await page.key("Tab", SHIFT);
    assert.equal(await focused(), "before");
    await sleep(500);
    assert.equal(await focused(), "before");
    // and left alone, the focus goes on into the notch
    await page.key("Escape");
    await sleep(500);
    await page.ev(`document.getElementById("before").focus()`);
    await page.key("Tab");
    assert.ok(await page.until(`document.activeElement.id === "inside"`));
  } finally {
    await page.close();
  }
});

test("the focus moved on inside the notch before a late frame stays there, not taken back to the first key", {
  skip: NO_CHROMIUM,
}, async () => {
  const page = await openChromium("notch-focus-inside", { width: 500, height: 320 });
  try {
    await page.navigate(`${await page.bundle("test/notchFocus.page.tsx")}#two`);
    await page.until(`!!document.querySelector(".notch-peek")`);
    await page.settle();
    // frames come late, as on a busy machine
    await page.ev(`(() => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => setTimeout(() => frame(f), 400);
    })()`);
    const focused = () => page.ev<string>("document.activeElement.id");
    // opened by its shortcut, then a click on the second key before the frame: the keys after it must reach that one
    await page.key(".", CTRL);
    assert.ok(await page.until(`document.querySelector(".notch").hasAttribute("data-open")`));
    const { x, y } = await page.ev<{ x: number; y: number }>(`(() => {
      const r = document.getElementById("second").getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await page.click(x, y);
    assert.equal(await focused(), "second");
    await sleep(800);
    assert.equal(await focused(), "second");
    // and left alone, the focus goes to the first key
    await page.key("Escape");
    await sleep(800);
    await page.key(".", CTRL);
    assert.ok(await page.until(`document.activeElement.id === "inside"`));
  } finally {
    await page.close();
  }
});

test("a click that comes with the pointer's arrival only opens the notch: it presses no key", {
  skip: NO_CHROMIUM,
}, async () => {
  const page = await openChromium("notch-press", { width: 500, height: 320 });
  try {
    await page.navigate(await page.bundle("test/notchFocus.page.tsx"));
    await page.until(`!!document.querySelector(".notch-peek")`);
    await page.settle();
    // the clock the notch reads, moved by hand
    await page.ev(`(() => {
      let now = 1e12;
      Date.now = () => now;
      window.later = (ms) => (now += ms);
    })()`);
    const pressed = () => page.ev<number>(`Number(document.getElementById("inside").dataset.pressed ?? 0)`);
    const open = () => page.ev<boolean>(`document.querySelector(".notch").hasAttribute("data-open")`);
    // a point of the key at rest where the Run key comes up when it opens
    const { x, y } = await page.ev<{ x: number; y: number }>(`(() => {
      const at = document.querySelector(".notch-peek").getBoundingClientRect();
      const run = document.getElementById("inside").getBoundingClientRect();
      return { x: run.left + run.width / 2, y: at.top + at.height / 2 };
    })()`);
    const move = (x: number, y: number) =>
      page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, pointerType: "mouse" });
    const under = () => page.until(`document.elementFromPoint(${x}, ${y})?.id === "inside"`);
    await move(x, y);
    assert.ok(await under(), "the key comes up under the pointer");
    await page.click(x, y);
    assert.equal(await pressed(), 0);
    assert.equal(await open(), true);
    assert.equal(await page.ev("document.activeElement === document.body"), true, "nor does it take the focus");
    await page.ev("window.later(300)");
    await page.click(x, y);
    assert.equal(await pressed(), 1);
    // opened by its shortcut, the keyboard and the pointer press at once
    await move(5, 5);
    await page.key("Escape");
    await page.until(`!document.querySelector(".notch").hasAttribute("data-open")`);
    await page.key(".", CTRL);
    assert.ok(await page.until(`document.activeElement.id === "inside"`));
    await page.key("Enter");
    assert.equal(await pressed(), 2);
    await move(x, y);
    await under();
    await page.click(x, y);
    assert.equal(await pressed(), 3);
  } finally {
    await page.close();
  }
});

test("a resting ▶ is greyed while the Run key is off, and says why, at rest and in the open notch", {
  skip: NO_CHROMIUM,
}, async () => {
  const page = await openChromium("notch-off", { width: 700, height: 420 });
  try {
    await page.resize(700, 420);
    await page.navigate(await page.bundle("test/notchOff.page.tsx"));
    await page.until(`!!document.querySelector(".notch-peek")`);
    await page.settle();
    const at = () =>
      page.ev<{ off: boolean; title: string; said: string | null; grey: string }>(`(() => {
        const key = document.querySelector(".notch-peek");
        return {
          off: key.hasAttribute("data-off"),
          title: key.title,
          said: key.getAttribute("aria-description"),
          grey: getComputedStyle(document.querySelector(".notch-peek-visual")).opacity,
        };
      })()`);
    const on = { off: false, title: "Run controls (Ctrl .)", said: null, grey: "1" };
    assert.deepEqual(await at(), on);

    const why = "No board is plugged in";
    await page.ev(`window.off(${JSON.stringify(why)})`);
    await page.until(`document.querySelector(".notch-peek").hasAttribute("data-off")`);
    assert.deepEqual(await at(), { off: true, title: why, said: why, grey: "0.45" });
    // a replay's ▶ plays what is there
    await page.ev(`window.replay(true)`);
    await page.until(`!document.querySelector(".notch-peek").hasAttribute("data-off")`);
    assert.deepEqual(await at(), on);
    await page.ev(`window.replay(false)`);
    await page.until(`document.querySelector(".notch-peek").hasAttribute("data-off")`);

    // the pointer opens it: what now lies under it says the reason too
    const [x, y] = await page.middle(`document.querySelector(".notch-peek")`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await page.until(`document.querySelector(".notch").hasAttribute("data-open")`);
    await page.settle();
    const under = (at: string) => page.ev<string>(`document.elementFromPoint(${at}).closest("[title]")?.title ?? ""`);
    assert.equal(await under(`${x}, ${y}`), why);
    const [lx, ly] = await page.middle(`document.querySelector(".line")`);
    assert.equal(await under(`${lx}, ${ly}`), why);

    await page.ev(`window.off(null)`);
    await page.until(`!document.querySelector(".notch-peek").hasAttribute("data-off")`);
    assert.deepEqual(await at(), on);
    assert.equal(await under(`${lx}, ${ly}`), "");
  } finally {
    await page.close();
  }
});
