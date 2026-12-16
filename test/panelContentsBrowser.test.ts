import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, CTRL, MOD, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// A panel with several contents, and ToolBar, in Chromium (panelContents.page.tsx): what the panel carries as the
// content swaps, what each content keeps, that the ones off take no focus, no keys and draw nothing, where the focus
// goes, and that one content is as before. Skipped where no Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  // a GPU in software, so the 3D view draws headless too
  page = await openChromium("panel-contents", { width: 1000, height: 700, args: ["--enable-unsafe-swiftshader"] });
  url = await page.bundle("test/panelContents.page.tsx", {
    body: "margin:0;font:13px sans-serif",
    head: "<style>*{box-sizing:border-box}</style>",
  });
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const open = async (query = "") => {
  await page.navigate(url + query);
  await page.until('!!document.querySelector(".panel.side .panel-body")');
  await ev("document.fonts.ready.then(() => true)");
};
const set = async (patch: object) => {
  await ev(`window.panelUi(${JSON.stringify(patch)})`);
  await page.settle();
};
const panel = ".panel.side";
const on = `${panel} > .panel-inner > .panel-body:not(.pb-content-off)`;
const body = (id: string) => `${panel} > .panel-inner > .panel-body[data-pb-content="${id}"]`;
const click = async (selector: string) => {
  const [x, y] = await ev<[number, number]>(
    `(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
  await page.click(x, y);
};
/** What the panel's head and slim bar say now. */
const carries = () =>
  ev<{ name: string; count: string; slim: string; head: string; help: string }>(
    `(() => { const p = document.querySelector('${panel}');
      const seen = (e) => e.checkVisibility();
      const head = [...p.querySelectorAll('.panel-head button, .panel-head small')].filter(seen)
        .map((e) => e.getAttribute('aria-label') ?? e.textContent).join('|');
      return { name: p.getAttribute('aria-label'), count: p.querySelector('.panel-slim .count')?.textContent ?? '',
        slim: p.querySelector('.panel-slim .name').textContent, head, help: p.dataset.help ?? '' }; })()`,
  );
const iconOf = () =>
  ev<string>(
    `document.querySelector('${panel} .panel-slim').innerHTML.match(/#?i-[a-z-]+|data-icon="[a-z-]+"/g)?.join() ?? document.querySelector('${panel} .panel-slim').innerHTML`,
  );
const width = () => ev<number>(`document.querySelector('${panel}').getBoundingClientRect().width`);
const state = () => ev<Window["state"]>("window.state");
const active = () =>
  ev<string>(
    `(() => { const a = document.activeElement; return a.id || a.getAttribute('aria-label') || a.className || a.tagName; })()`,
  );

test("one content is as before: no wrapper, one body, nothing made focusable", options, async () => {
  await open("?one=1");
  assert.equal(await ev(`document.querySelectorAll('.pb-panel-head, [data-pb-content], .pb-content-off').length`), 0);
  assert.equal(await ev(`document.querySelectorAll('${panel} .panel-body').length`), 1);
  assert.equal(await ev(`document.querySelector('${panel} > .panel-inner').hasAttribute('tabindex')`), false);
  assert.equal(await ev(`document.querySelector('output[data-shown="one"]').textContent`), "true");
  assert.equal((await carries()).name, "Icon");
});

test("the name, count, head and slim bar follow the content; width and open stay", options, async () => {
  await open();
  assert.deepEqual(await carries(), {
    name: "Icon",
    count: "5",
    slim: "Icon",
    head: "5|Copy icon|Hide Icon",
    help: "icon-help",
  });
  const iconIcon = await iconOf();
  await ev(`document.querySelector('${panel} .panel-handle').focus()`);
  await page.key("ArrowLeft");
  await page.settle();
  const wide = await width();
  assert.ok(wide > 300, `${wide}`);
  await click("#to-sim");
  await page.settle();
  assert.deepEqual(await carries(), {
    name: "Simulate",
    count: "",
    slim: "Simulate",
    head: "StepTest|Hide Simulate",
    help: "",
  });
  assert.notEqual(await iconOf(), iconIcon, "the slim bar's icon follows");
  assert.equal(await width(), wide);
  assert.equal(
    await ev(`document.querySelector('${panel} .panel-handle').getAttribute('aria-label')`),
    "Simulate width",
  );
  // closed stays closed across a swap
  await set({ hidden: true });
  await click("#to-icon");
  await page.settle();
  assert.equal(await width(), 38);
  assert.equal((await carries()).slim, "Icon");
});

test("each content keeps its scroll, its text, its fold and its state, mounted once", options, async () => {
  await open();
  const mounted = (await state()).mounts;
  assert.equal(mounted, 2, "both are mounted from the start");
  await click('[aria-label="icon field"]');
  await page.send("Input.insertText", { text: "typed" });
  await ev(`document.querySelector('${body("icon")} summary').click()`);
  await ev(
    `[...document.querySelectorAll('${body("icon")} button')].find((b) => b.textContent.startsWith('icon count')).click()`,
  );
  await ev(`document.querySelector('${body("icon")}').scrollTop = 250`);
  await ev(`document.querySelector('[data-inner="icon"]').scrollTop = 70`);
  await set({ content: "sim" });
  await ev(`document.querySelector('${body("sim")}').scrollTop = 40`);
  await set({ content: "icon" });
  assert.equal(await ev(`document.querySelector('${body("icon")}').scrollTop`), 250);
  assert.equal(await ev(`document.querySelector('[data-inner="icon"]').scrollTop`), 70);
  assert.equal(await ev(`document.querySelector('[aria-label="icon field"]').value`), "typed");
  assert.equal(await ev(`document.querySelector('${body("icon")} details').open`), true);
  assert.ok(await ev(`document.querySelector('${body("icon")}').textContent.includes('icon count 1')`));
  await set({ content: "sim" });
  assert.equal(await ev(`document.querySelector('${body("sim")}').scrollTop`), 40);
  assert.equal((await state()).mounts, mounted);
});

test("a content that is off takes no focus and no keys", options, async () => {
  await open();
  assert.equal(await ev(`document.querySelector('output[data-shown="icon"]').textContent`), "true");
  assert.equal(await ev(`document.querySelector('output[data-shown="sim"]').textContent`), "false");
  await ev("document.activeElement.blur()");
  await page.key("j", MOD);
  await page.key("/");
  await sleep(100);
  assert.deepEqual((await state()).keys, ["icon run", "icon insert"]);
  await set({ content: "sim" });
  await ev("(window.state.keys = [], document.activeElement.blur())");
  await page.key("j", CTRL === MOD ? CTRL : MOD);
  await page.key("/");
  await sleep(100);
  assert.deepEqual((await state()).keys, ["sim run", "sim insert"]);
  // Tab through the whole page: never into the content that is off
  await ev("document.querySelector('#to-icon').focus()");
  for (let i = 0; i < 40; i++) {
    await page.key("Tab");
    assert.equal(await ev(`!!document.activeElement.closest('[data-pb-content="icon"]')`), false, `Tab ${i}`);
  }
});

test("a content that is off draws nothing: a live plot, a note graph, a 3D view", options, async () => {
  await open();
  await sleep(500);
  const draws = async () => ({ scope: 0, graph: 0, scene: 0, ...(await state()).draws });
  const start = await draws();
  await sleep(500);
  assert.deepEqual(await draws(), start, "off from the start, though the run goes on");
  await set({ content: "sim" });
  await sleep(500);
  const shown = await draws();
  assert.ok(shown.scope > 3, `the plot draws: ${shown.scope}`);
  assert.ok(shown.graph > 0, `the graph draws: ${shown.graph}`);
  const webgl = await ev<boolean>(`!!document.createElement('canvas').getContext('webgl2')`);
  if (webgl) assert.ok(shown.scene > 3, `the 3D view draws: ${shown.scene}`);
  await set({ content: "icon" });
  await sleep(100);
  const off = await draws();
  await sleep(600);
  assert.deepEqual(await draws(), off, "nothing is drawn while off, though the run goes on");
  await set({ content: "sim" });
  await sleep(300);
  const again = await draws();
  assert.ok(again.scope > off.scope && again.graph > off.graph, `drawn again: ${JSON.stringify(again)}`);
  if (webgl) assert.ok(again.scene > off.scene);
});

test("the focus in a content that goes goes to the panel, and only then", options, async () => {
  const inPanel = () => ev<boolean>(`document.activeElement === document.querySelector('${panel} > .panel-inner')`);
  await open();
  await click('[aria-label="icon field"]');
  await set({ content: "sim" });
  assert.ok(await inPanel(), `from the body: ${await active()}`);
  await page.key("Tab");
  assert.ok(
    await ev(
      `!!document.activeElement.closest('${panel}') && !document.activeElement.closest('[data-pb-content="icon"]')`,
    ),
  );
  await set({ content: "icon" });
  await ev(`document.querySelector('[aria-label="Copy icon"]').focus()`);
  await set({ content: "sim" });
  assert.ok(await inPanel(), `from the head: ${await active()}`);
  // the focus elsewhere stays
  await click("#to-icon");
  await page.settle();
  assert.equal(await active(), "to-icon");
  // a content that is taken away altogether
  await click('[aria-label="icon field"]');
  await set({ gone: true });
  assert.ok(await inPanel(), `from a content taken away: ${await active()}`);
  // the hide key is the panel's own: a swap leaves the focus on it
  await set({ gone: false });
  await ev(`document.querySelector('${panel} .hide-key').focus()`);
  await set({ content: "sim" });
  assert.equal(await active(), "Hide Simulate");
});

test("a menu opened from a content closes when it goes", options, async () => {
  await open();
  await click('[aria-label="icon pick"]');
  await page.until('!!document.querySelector(".select-float")');
  await set({ content: "sim" });
  assert.equal(await ev(`!!document.querySelector('.select-float')`), false);
  await set({ content: "icon" });
  assert.equal(await ev(`!!document.querySelector('.select-float')`), false, "and stays closed");
});

test("a panel lying over the main view swaps and stays open", options, async () => {
  await open();
  await set({ hidden: true, overlay: true });
  await click('[aria-label="icon field"]');
  await set({ content: "sim" });
  assert.ok(await ev(`document.querySelector('${panel}').classList.contains('overlay')`));
  assert.ok(await ev(`document.activeElement === document.querySelector('${panel} > .panel-inner')`));
  assert.ok(await ev(`document.querySelector('${on}').checkVisibility({ visibilityProperty: true })`));
  assert.equal(await ev(`!!document.querySelector('.pb-toolbar')`), false, "no tool bar while the panel is over");
});

test(
  "the tool bar: at the top centre of the main view while the panel is closed, wrapping when narrow",
  options,
  async () => {
    await open();
    const bar = () =>
      ev<{ mid: number; top: number; left: number; right: number; height: number } | null>(
        `(() => { const b = document.querySelector('.pb-toolbar'); if (!b) return null;
        const r = b.getBoundingClientRect(), v = document.querySelector('#view').getBoundingClientRect();
        return { mid: r.x + r.width / 2 - (v.x + v.width / 2), top: r.y - v.y, left: r.x - v.x,
          right: v.right - r.right, height: r.height }; })()`,
      );
    assert.equal(await bar(), null, "open: no bar");
    await set({ hidden: true });
    const wide = (await bar())!;
    assert.ok(Math.abs(wide.mid) <= 1 && wide.top === 12, JSON.stringify(wide));
    assert.equal(await ev(`document.querySelector('.pb-toolbar').getAttribute('aria-label')`), "Drawing tools");
    await page.resize(300, 700);
    await page.settle();
    const narrow = (await bar())!;
    assert.ok(narrow.height > wide.height && narrow.left >= 11 && narrow.right >= 11, JSON.stringify(narrow));
    await page.resize(1000, 700);
    await set({ hidden: false });
    assert.equal(await bar(), null);
  },
);
