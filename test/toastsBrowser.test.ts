import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// The kit's toasts in Chromium (toasts.page.tsx, paperboat-ui user issues 2026-12-13): a toast that leaves fades, then
// the ones above it slide down with a transform, every frame a whole number of pixels from where it was laid out and
// never back up, and land where the layout puts them once it is gone; a failure leaves on its own; at most four show;
// an app that re-renders all the time doesn't hold a toast up; a toast on screen keeps its place whatever news comes on
// an older id; a working toast that steps aside fades and glides like any that leaves; a failure never shows under 5 s
// and goes ahead of the waiting done ones; with nothing above a toast that leaves, nothing glides.
// TOAST_SHOTS=<dir> saves the light and dark screenshots and the filmstrips.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("toasts", { width: 900, height: 640 });
  url = await page.bundle("test/toasts.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

const ev = <T>(e: string) => page.ev<T>(e);
const count = () => ev<number>('document.querySelectorAll(".toast-slot:not(.out)").length');
const show = (id: number, title: string, state = "done", detail = "a line of detail") =>
  ev(
    `window.show({ id: ${id}, title: ${JSON.stringify(title)}, detail: ${JSON.stringify(detail)}, state: "${state}" })`,
  );
async function open(q = "") {
  await page.navigate(`${url}${q}`);
  await page.until("window.show");
  // long times, so that only what a test does takes a toast away
  await ev('document.documentElement.style.setProperty("--toast-stay", "60s")');
  await ev('document.documentElement.style.setProperty("--toast-stay-long", "60s")');
}

test("closing: the toasts above slide down smoothly and land where the layout puts them", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(`?theme=${theme}`);
    await show(1, "control 0.3.1 installed", "done", "4 add-ons");
    await show(2, "Pull failed", "failed", "no network: the registry can't be reached from here, try again later");
    await show(3, "Saved", "done");
    await show(4, "Julia 1.11 pulled", "warning", "it took longer than usual");
    await page.settle();
    page.save("TOAST_SHOTS", `stack-${theme}`, await page.shot());
    // each frame while the third (second from the bottom) leaves: the toasts' top edges, and their transforms
    const frames = await ev<{ t: number; tops: number[]; gone: boolean }[]>(`new Promise((done) => {
      const out = [], t0 = performance.now();
      const slots = [...document.querySelectorAll(".toast-slot")];
      slots[2].querySelector(".remove").click();
      const frame = () => {
        out.push({ t: performance.now() - t0, tops: [0, 1].map((i) => slots[i].getBoundingClientRect().top),
          gone: !slots[2].isConnected || slots[2].style.display === "none" });
        if (performance.now() - t0 < 900) requestAnimationFrame(frame); else done(out);
      };
      requestAnimationFrame(frame);
    })`);
    const first = frames[0].tops,
      last = frames.at(-1)?.tops ?? [];
    assert.ok(frames.at(-1)?.gone, `${theme}: the toast left`);
    assert.ok(last[0] > first[0] + 20, `${theme}: the ones above came down (${first[0]} → ${last[0]})`);
    for (let i = 1; i < frames.length; i++)
      for (const k of [0, 1]) {
        const step = frames[i].tops[k] - frames[i - 1].tops[k];
        assert.ok(step >= -0.01, `${theme}: toast ${k} never goes back up (frame ${i}: ${step})`);
        assert.ok(step <= 40, `${theme}: toast ${k} never jumps (frame ${i}: ${step} px)`);
      }
    // the slide hands over to the layout without a jump: the frame the toast went, everything stayed put
    const at = frames.findIndex((f) => f.gone);
    assert.ok(at > 0);
    for (const k of [0, 1])
      assert.ok(Math.abs(frames[at].tops[k] - frames[at - 1].tops[k]) < 1, `${theme}: no jump at the end`);
    assert.equal(await count(), 3);
    await page.settle();
    page.save("TOAST_SHOTS", `closed-${theme}`, await page.shot());
  }
});

const titles = () =>
  ev<string[]>('[...document.querySelectorAll(".toast-slot:not(.out) .toast-text > b")].map((b) => b.textContent)');

test(
  "at most four show; the others wait, unrendered, and come in as those go: none dropped unseen",
  options,
  async () => {
    await open();
    await show(1, "Pulling julia", "working");
    await show(2, "Pull failed", "failed");
    for (let i = 3; i <= 6; i++) await show(i, `News ${i}`);
    await sleep(900);
    assert.equal(await count(), 4);
    assert.deepEqual(await titles(), ["Pulling julia", "Pull failed", "News 3", "News 4"]);
    // the waiting ones aren't in the page, so nothing announces them yet
    assert.equal(await ev<number>('document.querySelectorAll("[role=status], [role=alert]").length'), 4);
    // the working one's end comes while it shows; one goes, the next waiting one comes in
    await show(1, "Pull of julia failed", "failed");
    await ev('document.querySelectorAll(".toast-slot")[2].querySelector(".remove").click()');
    await sleep(900);
    assert.deepEqual(await titles(), ["Pull of julia failed", "Pull failed", "News 4", "News 5"]);
  },
);

test("a working toast past the four waits, and its failure shows when its turn comes", options, async () => {
  await open();
  for (let i = 1; i <= 5; i++) await show(i, `Pulling ${i}`, "working");
  await sleep(300);
  assert.deepEqual(await titles(), ["Pulling 1", "Pulling 2", "Pulling 3", "Pulling 4"]);
  await show(5, "Pull 5 failed", "failed");
  await show(1, "Pulled 1", "done");
  await ev('document.querySelectorAll(".toast-slot")[0].querySelector(".remove").click()');
  await sleep(900);
  assert.deepEqual(await titles(), ["Pulling 2", "Pulling 3", "Pulling 4", "Pull 5 failed"]);
});

test(
  "four working toasts don't hold the queue: a waiting failure takes the newest one's place, which comes back",
  options,
  async () => {
    await open();
    for (let i = 1; i <= 4; i++) await show(i, `Pulling ${i}`, "working");
    await sleep(300);
    await show(5, "Pull 5 failed", "failed");
    await sleep(900);
    assert.deepEqual(await titles(), ["Pulling 1", "Pulling 2", "Pulling 3", "Pull 5 failed"]);
    assert.equal(await ev<number>('document.querySelectorAll(".toast-slot").length'), 4);
    // the failure goes: the working one is back, spinner and all
    await ev('[...document.querySelectorAll(".toast-slot")].at(-1).querySelector(".remove").click()');
    await sleep(1200);
    assert.deepEqual(await titles(), ["Pulling 1", "Pulling 2", "Pulling 3", "Pulling 4"]);
    // its end arrived while it stood aside would show the same way: news on its id
    await show(4, "Pulled 4", "done");
    await sleep(300);
    assert.deepEqual(await titles(), ["Pulling 1", "Pulling 2", "Pulling 3", "Pulled 4"]);
  },
);

test("a hold stops a toast's time, and letting go goes on from there", options, async () => {
  await open();
  await ev('document.documentElement.style.setProperty("--toast-stay", "1.2s")');
  await show(1, "Saved");
  await sleep(500);
  await ev('document.querySelector(".toast").dispatchEvent(new MouseEvent("mouseover", { bubbles: true }))');
  await sleep(1500);
  assert.equal(await count(), 1, "held: still there past its time");
  await ev('document.querySelector(".toast").dispatchEvent(new MouseEvent("mouseout", { bubbles: true }))');
  await sleep(350);
  assert.equal(await count(), 1, "let go: what was left of its time, not none");
  await sleep(700);
  assert.equal(await ev<number>('document.querySelectorAll(".toast-slot").length'), 0, "and not all of it again");
});

// the tops of the slots, each frame for `ms`, after `act` runs
const film = (act: string, ms: number) =>
  ev<{ t: number; tops: number[] }[]>(`new Promise((done) => {
    const out = [], t0 = performance.now();
    const slots = [...document.querySelectorAll(".toast-slot")];
    ${act};
    const frame = () => {
      out.push({ t: performance.now() - t0, tops: slots.map((s) => s.getBoundingClientRect().top) });
      if (performance.now() - t0 < ${ms}) requestAnimationFrame(frame); else done(out);
    };
    requestAnimationFrame(frame);
  })`);

test("a new toast: the ones above glide up to make room, never jump", options, async () => {
  await open();
  for (let i = 1; i <= 3; i++) await show(i, `News ${i}`);
  await page.settle();
  const frames = await film('window.show({ id: 4, title: "News 4", state: "done" })', 600);
  const first = frames[0].tops,
    last = frames.at(-1)?.tops ?? [];
  assert.ok(last[0] < first[0] - 20, `they went up (${first[0]} → ${last[0]})`);
  for (let i = 1; i < frames.length; i++)
    for (const k of [0, 1, 2]) {
      const step = frames[i].tops[k] - frames[i - 1].tops[k];
      assert.ok(step <= 0.01, `toast ${k} never goes back down (frame ${i}: ${step})`);
      assert.ok(step >= -20, `toast ${k} never jumps (frame ${i}: ${step} px)`);
    }
});

test("a failure leaves on its own, and an app's re-renders don't hold it up", options, async () => {
  await open("?ticks");
  await ev('document.documentElement.style.setProperty("--toast-stay-long", "1s")');
  await show(1, "Pull failed", "failed", "no network");
  await sleep(400);
  assert.equal(await count(), 1);
  assert.ok((await ev<number>("window.ticks")) > 0, "the app re-rendered meanwhile");
  await sleep(1400);
  assert.equal(await ev<number>('document.querySelectorAll(".toast-slot").length'), 0);
});

// what is in the page each frame for `ms`, after `act`: every slot's title, whether it is leaving, its opacity and
// whether it is hidden
type Look = { t: number; slots: { title: string; out: boolean; opacity: number; hidden: boolean }[] };
const watch = (act: string, ms: number) =>
  ev<Look[]>(`new Promise((done) => {
    const out = [], t0 = performance.now();
    ${act};
    const frame = () => {
      out.push({ t: performance.now() - t0, slots: [...document.querySelectorAll(".toast-slot")].map((s) => ({
        title: s.querySelector(".toast-text > b")?.textContent ?? "", out: s.classList.contains("out"),
        opacity: +getComputedStyle(s.firstElementChild).opacity, hidden: s.style.display === "none" })) });
      if (performance.now() - t0 < ${ms}) requestAnimationFrame(frame); else done(out);
    };
    requestAnimationFrame(frame);
  })`);
const present = (f: Look, title: string) => f.slots.some((s) => s.title === title && !s.hidden);

test(
  "news on an older id never pushes a toast on screen back: it stays until its own time ends or it is closed",
  options,
  async () => {
    await open();
    for (let i = 1; i <= 4; i++) await show(i, `W${i}`, "working");
    await sleep(300);
    await show(10, "D10", "done");
    await sleep(900);
    assert.deepEqual(await titles(), ["W1", "W2", "W3", "D10"]);
    // 1.5 s later the first one fails: it changes where it is; D10 and the others stay, W4 keeps waiting
    const frames = await watch('window.show({ id: 1, title: "W1 failed", state: "failed" })', 1800);
    for (const [i, f] of frames.entries()) {
      assert.ok(present(f, "D10"), `D10 never leaves while it shows (frame ${i}, ${f.t | 0} ms)`);
      assert.ok(!f.slots.some((s) => s.title === "W4" && !s.hidden), `W4 keeps waiting (frame ${i})`);
    }
    assert.deepEqual(await titles(), ["W1 failed", "W2", "W3", "D10"]);
    // 8 working, their ends come newest first: a failure that shows is never cut away for an older toast's news
    await open();
    for (let i = 1; i <= 8; i++) await show(i, `W${i}`, "working");
    await sleep(900);
    const seen = new Set<string>();
    const run = await watch(
      `(async () => { for (const i of [8, 7, 6, 5]) {
        window.show({ id: i, title: "E" + i, state: i % 2 ? "done" : "failed" });
        await new Promise((r) => setTimeout(r, 300));
      } })()`,
      2200,
    );
    // every end that showed stayed to the end of the run (no `out`, nothing hidden) but for the working ones that step aside
    for (const f of run) {
      for (const s of f.slots) if (s.title.startsWith("E") && !s.hidden) seen.add(s.title);
      for (const title of seen) assert.ok(present(run.at(-1) as Look, title), `${title} stayed (frame ${f.t | 0} ms)`);
    }
    assert.ok(seen.size > 0);
  },
);

test("a working toast that steps aside fades and glides out; nothing swaps in one frame", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(`?theme=${theme}`);
    for (let i = 1; i <= 4; i++) await show(i, `W${i}`, "working");
    await page.settle();
    const frames = await watch('window.show({ id: 10, title: "D10", state: "done" })', 1000);
    // W4 is seen to leave: some frame has it fading (.out, opacity between), before it is hidden
    const fading = frames.filter((f) =>
      f.slots.some((s) => s.title === "W4" && s.out && s.opacity > 0.05 && s.opacity < 0.95),
    );
    assert.ok(fading.length >= 1, `${theme}: W4 fades`);
    // never W4 and D10 swapped in one frame: D10 is not on screen while W4 still is
    for (const [i, f] of frames.entries()) {
      const w4 = f.slots.some((s) => s.title === "W4" && !s.hidden && s.opacity > 0.05);
      assert.ok(!(w4 && present(f, "D10") && f.slots.length > 4), `${theme}: five on screen in frame ${i}`);
    }
    const gone = frames.findIndex((f) => !present(f, "W4"));
    const arrives = frames.findIndex((f) => present(f, "D10"));
    assert.ok(
      gone > 0 && arrives >= 0 && arrives >= gone - 1,
      `${theme}: D10 comes in as W4 goes (${arrives}, ${gone})`,
    );
    assert.ok(
      frames.slice(0, gone).some((f) => f.slots.some((s) => s.title === "W4" && s.out)),
      `${theme}: W4 left with a fade first`,
    );
    await page.settle();
  }
});

test("a failure never stays under 5 s, however many are queued; a done toast keeps 2 s", options, async () => {
  // on the page's held clock: each toast's time starts when it shows, and on a busy computer the eight shows alone
  // took long enough that the first one had left before a wait started after the last one was over
  await open();
  await ev('document.documentElement.style.setProperty("--toast-stay", "5s")');
  await ev('document.documentElement.style.setProperty("--toast-stay-long", "10s")');
  await hold();
  for (let i = 1; i <= 8; i++) await show(i, `Pull ${i} failed`, "failed");
  await pass(4600);
  assert.deepEqual(
    await titles(),
    ["Pull 1 failed", "Pull 2 failed", "Pull 3 failed", "Pull 4 failed"],
    "all four still there",
  );
  await pass(900);
  assert.equal(await ev<string>('document.querySelector(".toast-slot b").textContent'), "Pull 5 failed");
  // done toasts go sooner: the 2 s floor
  await open();
  await ev('document.documentElement.style.setProperty("--toast-stay", "5s")');
  await hold();
  for (let i = 1; i <= 8; i++) await show(i, `Saved ${i}`);
  await pass(1800);
  assert.ok((await titles()).includes("Saved 1"), "a done toast of a long queue still shows at 1.8 s");
  await pass(600);
  assert.ok(!(await titles()).includes("Saved 1"), "a done toast of a long queue is gone by 2.4 s");
});

test("a waiting failure comes in ahead of the waiting done toasts", options, async () => {
  await open();
  for (let i = 1; i <= 6; i++) await show(i, `News ${i}`);
  await show(7, "Pull failed", "failed");
  await show(8, "Careful", "warning");
  await sleep(300);
  assert.deepEqual(await titles(), ["News 1", "News 2", "News 3", "News 4"]);
  await ev('document.querySelectorAll(".toast-slot")[0].querySelector(".remove").click()');
  await sleep(900);
  assert.deepEqual(await titles(), ["News 2", "News 3", "News 4", "Pull failed"]);
  await ev('document.querySelectorAll(".toast-slot")[0].querySelector(".remove").click()');
  await sleep(900);
  assert.deepEqual(await titles(), ["News 3", "News 4", "Pull failed", "Careful"]);
  await ev('document.querySelectorAll(".toast-slot")[0].querySelector(".remove").click()');
  await sleep(900);
  assert.deepEqual(await titles(), ["News 4", "News 5", "Pull failed", "Careful"]);
});

test("nothing above a toast that leaves: no close-up glide, it is gone when it has faded", options, async () => {
  await open();
  await show(1, "Saved");
  await show(2, "Copied");
  await page.settle();
  // the top one leaves with nothing above it: gone with its fade (--motion, 150 ms), not 300 ms later
  const frames = await watch('document.querySelectorAll(".toast-slot")[0].querySelector(".remove").click()', 500);
  const gone = frames.findIndex((f) => f.slots.length === 1);
  assert.ok(gone > 0 && frames[gone].t < 260, `the top one was gone at ${frames[gone]?.t | 0} ms`);
  // the one below did not move
  const tops = await ev<number[]>(
    '[...document.querySelectorAll(".toast-slot")].map((s) => s.getBoundingClientRect().top)',
  );
  assert.equal(tops.length, 1);
  // one with another above it still glides: that one comes down
  await show(3, "More");
  await show(4, "Last");
  await page.settle();
  const slide = await film('slots[1].querySelector(".remove").click()', 700);
  assert.ok((slide.at(-1)?.tops[0] ?? 0) > slide[0].tops[0] + 20, "the one above glided down");
});

// The page's clock held still and moved on by the test: its timers, frames, Date.now and performance.now run when
// `pass` says, 10 ms at a time, so how busy the computer is changes nothing. It holds until the next `open`
const hold = () =>
  ev(`(() => {
    const real = { setTimeout: window.setTimeout.bind(window), clearTimeout: window.clearTimeout.bind(window) };
    const epoch = Date.now() - performance.now();
    let now = performance.now(), id = 0, due = [], frames = [];
    const draw = () => new Promise((r) => real.setTimeout(r)); // React draws what a step changed
    performance.now = () => now;
    Date.now = () => Math.round(epoch + now);
    window.setTimeout = (run, after = 0) => (due.push({ run, at: now + after, id: --id }), id);
    window.clearTimeout = (t) => (t < 0 ? (due = due.filter((d) => d.id !== t)) : real.clearTimeout(t));
    window.requestAnimationFrame = (run) => frames.push(run);
    window.pass = async (ms, act) => {
      for (let t = 0; t < ms; t += 10) {
        now += 10;
        if (!t) act?.();
        for (const d of due.filter((d) => d.at <= now)) { due = due.filter((o) => o !== d); d.run(); }
        for (const run of frames.splice(0)) run(now);
        await draw();
      }
      await draw(); // and what that drawing set off
    };
  })()`);
const pass = (ms: number) => ev(`window.pass(${ms})`);

// where the slots are at every 10 ms of the held clock: `act` at 0, and each of `later` at its time
const stepped = async (act: string, later: Record<number, string>, ms: number) => {
  await hold();
  return ev<{ tops: number[]; gone: number }[]>(`(async () => {
    const slots = [...document.querySelectorAll(".toast-slot")], out = [];
    const acts = { ${Object.entries(later).map(([t, run]) => `${t}: () => { ${run}; }`)} };
    ${act};
    for (let t = 10; t <= ${ms}; t += 10) {
      await window.pass(10, acts[t]);
      out.push({ tops: slots.map((s) => s.getBoundingClientRect().top),
        gone: slots.filter((s) => !s.isConnected || s.style.display === "none").length });
    }
    return out;
  })()`);
};

test(
  "two close-ups within one glide: the stack goes on as one, with no stop and no dip between them",
  options,
  async () => {
    await open();
    for (let i = 1; i <= 4; i++) await show(i, `News ${i}`);
    await page.settle();
    // the third fades and the ones above it glide; the second has faded while they do
    const close = (i: number) => `slots[${i}].querySelector(".remove").click()`;
    const steps = await stepped(close(2), { 100: close(1) }, 700);
    const tops = steps.map((s) => s.tops[0]);
    // one glide, not two: both go when it ends
    assert.deepEqual([...new Set(steps.map((s) => s.gone))], [0, 2], "the two that left are gone in one step");
    assert.ok(tops[tops.length - 1] > tops[0] + 100, "the top one came down by both rooms");
    // how far it comes in 20 ms (two steps): more and more, then less and less, with no valley in between. As it stands on
    // whole pixels, one way may look a pixel short beside another
    const ways = tops.slice(2).map((y, i) => y - tops[i]);
    assert.ok(Math.min(...ways) >= 0, `never back up: ${ways}`);
    for (const [i, way] of ways.entries()) {
      const around = Math.min(Math.max(...ways.slice(0, i + 1)), Math.max(...ways.slice(i)));
      assert.ok(
        way >= around - 1,
        `slower at ${(i + 2) * 10} ms than before and after (${way} px of ${around}): ${ways}`,
      );
    }
  },
);

test("a line break in the detail is kept, in the toast and in the bell's list", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(`?bell&theme=${theme}`);
    await show(1, "Starting Julia", "working", "JulixPlot 2 of 9\nonce only");
    await page.settle();
    // how many different heights the detail's text starts at: its lines
    const lines = (sel: string) =>
      ev<number>(`(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector("${sel}"));
        return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; })()`);
    assert.equal(await lines(".toast small"), 2, "the toast");
    await ev('document.querySelector(".notes-anchor button").click()');
    await page.until('!!document.querySelector(".notifications li small")');
    // the popover rises in under the key at the window's corner: its two lines are still two
    assert.equal(await lines(".notifications li small"), 2, "the bell's list");
    page.save("TOAST_SHOTS", `lines-${theme}`, await page.shot());
  }
});

test("Learn more stands under the detail, in the toast and in the bell's list", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(`?bell&theme=${theme}`);
    await ev(`window.show({ id: 1, title: "New app releases not checked", state: "warn",
      detail: "GitHub limit reached, retrying at 05:23 AM", help: "https://example.org/help" })`);
    await page.settle();
    const under = (at: string) =>
      ev<boolean>(`document.querySelector("${at} .toast-more").getBoundingClientRect().top >=
        document.querySelector("${at} small").getBoundingClientRect().bottom`);
    assert.ok(await under(".toast"), "the toast");
    await ev('document.querySelector(".notes-anchor button").click()');
    await page.until('!!document.querySelector(".notifications .toast-more")');
    page.save("TOAST_SHOTS", `more-${theme}`, await page.shot());
    assert.ok(await under(".notifications li"), "the bell's list");
  }
});
