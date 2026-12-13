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

test("at most four show: a fifth sends the oldest away, a working one last", options, async () => {
  await open();
  await show(1, "Pulling julia", "working");
  for (let i = 2; i <= 5; i++) await show(i, `News ${i}`);
  await sleep(900);
  assert.equal(await count(), 4);
  const titles = await ev<string[]>(
    '[...document.querySelectorAll(".toast-slot:not(.out) .toast > div > b")].map((b) => b.textContent)',
  );
  assert.deepEqual(titles, ["Pulling julia", "News 3", "News 4", "News 5"]);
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
