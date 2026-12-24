// The settings of a shared hub's guest (paperboat-ui#664), through the hook an app uses: what they pick stays, in their
// own browser, whatever they pick next.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { url: "https://hub.example/simplicial/" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  localStorage: dom.window.localStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const { browserSettingsIO, loadSettings, useSettings } = await import("../src/workspace/settings.ts");
const KEY = "simplicial.guest.settings";
type Shown = { theme: string; scale: number };

/** A page of the app as it opens: what its settings are, and a pick as a person makes it. */
async function open(io = browserSettingsIO(KEY)) {
  const loaded = await loadSettings(io);
  let shown!: Shown, set!: (key: string, value: never) => void;
  function Probe() {
    const [s, pick] = useSettings(io, loaded);
    shown = s as unknown as Shown;
    set = pick as never;
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Probe)));
  return {
    io,
    look: () => [shown.theme, shown.scale],
    pick: (key: string, value: unknown) => act(async () => set(key, value as never)),
    close: () => act(async () => root.unmount()),
  };
}
/** Another tab of this browser wrote: what the browser tells this one. */
const told = (key: string | null) =>
  act(async () => void window.dispatchEvent(new dom.window.StorageEvent("storage", { key })));

test("a guest's second pick leaves the first, and both are there after a reload", async () => {
  localStorage.clear();
  const page = await open();
  assert.deepEqual(page.look(), ["system", 1]);
  await page.pick("theme", "light");
  await page.pick("scale", 1.25);
  assert.deepEqual(page.look(), ["light", 1.25]);
  await page.close();
  const again = await open();
  assert.deepEqual(again.look(), ["light", 1.25]);
  await again.close();
});

test("a pick in another tab shows here, and the next pick here keeps it", async () => {
  localStorage.clear();
  const page = await open(),
    tab = browserSettingsIO(KEY);
  await page.pick("theme", "dark");
  await tab.get();
  await tab.put({ scale: 1.25 });
  await told("another.key");
  assert.deepEqual(page.look(), ["dark", 1]);
  await told(KEY);
  assert.deepEqual(page.look(), ["dark", 1.25]);
  // written there and not told here yet
  await tab.put({ scale: 0.75 });
  await page.pick("theme", "light");
  assert.deepEqual(page.look(), ["light", 0.75]);
  await page.close();
});

test("what this browser kept before the shared settings moves in once, never over a guest's pick", async () => {
  localStorage.clear();
  const io = browserSettingsIO(KEY);
  await io.put({ theme: "dark" });
  assert.deepEqual(await io.put({ theme: "light", scale: 0.75, $fill: true }), { theme: "dark", scale: 0.75, rev: 2 });
});

test("with storage blocked the picks last as long as the page; what is kept and no table is nothing", async () => {
  localStorage.clear();
  localStorage.setItem(KEY, "[1]");
  const page = await open();
  assert.deepEqual(page.look(), ["system", 1]);
  await page.close();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw new Error("blocked");
    },
  });
  const blocked = await open();
  await blocked.pick("theme", "light");
  await blocked.pick("scale", 1.25);
  assert.deepEqual(blocked.look(), ["light", 1.25]);
  await blocked.close();
});
