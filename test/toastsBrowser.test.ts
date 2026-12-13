import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// The kit's toasts in Chromium (toasts.page.tsx, paperboat-ui user issues 2026-12-13): a toast that leaves fades, then
// the ones above it slide down with a transform, every frame a whole number of pixels from where it was laid out and
// never back up, and land where the layout puts them once it is gone; a failure leaves on its own; at most four show;
// an app that re-renders all the time doesn't hold a toast up. TOAST_SHOTS=<dir> saves the light and dark screenshots.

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
  ev<string[]>('[...document.querySelectorAll(".toast-slot:not(.out) .toast > div > b")].map((b) => b.textContent)');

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

test("two close-ups within one glide move the stack as one: it never stops in between", options, async () => {
  await open();
  for (let i = 1; i <= 4; i++) await show(i, `News ${i}`);
  await page.settle();
  const frames = await film(
    'slots[2].querySelector(".remove").click(); setTimeout(() => slots[1].querySelector(".remove").click(), 120)',
    1100,
  );
  const tops = frames.map((f) => f.tops[0]);
  const moving = tops.map((y, i) => (i ? y - tops[i - 1] : 0));
  const startAt = moving.findIndex((v) => v > 0.5),
    endAt = moving.length - 1 - [...moving].reverse().findIndex((v) => v > 0.5);
  assert.ok(startAt > 0 && endAt > startAt, "the top one came down");
  for (let i = startAt; i <= endAt; i++) assert.ok(moving[i] >= -0.01, `never back up (frame ${i})`);
  // one motion: between its first and last move, no run of still frames
  let still = 0;
  for (let i = startAt; i <= endAt; i++) {
    still = moving[i] < 0.5 ? still + 1 : 0;
    assert.ok(still < 3, `it stopped at frame ${i}`);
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
