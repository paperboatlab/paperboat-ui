// Start's exported parts (paperboat-ui#522): StartRow, StartOpening, and StartRecent, plus Start's
// headings and lists for screen readers and the delayed spinner / Cancel timings. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Element: dom.window.Element,
  Node: dom.window.Node,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  IS_REACT_ACT_ENVIRONMENT: true,
});

const out = path.join(import.meta.dirname, "../node_modules/.cache/start-parts-test.mjs");
await build({
  stdin: {
    contents: [
      'export { Start, StartOpening, StartRecent, StartRow } from "./src/workspace/index.ts";',
      'export { SPIN_AFTER, SAY_AFTER } from "./src/icons/Spinner.tsx";',
    ].join("\n"),
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
  loader: { ".css": "empty", ".svg": "text" },
});
const { Start, StartOpening, StartRecent, StartRow, SPIN_AFTER, SAY_AFTER } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const NOW = 1_764_150_000;
const RECENT = [
  { kind: "folder", path: "/home/me/projects/pendulum", at: NOW - 120, app: "simplicial" },
  { kind: "hub", path: "/home/me/hubs/tank-lab", at: NOW - 3600, app: "malachite" },
  { kind: "file", path: "/home/me/projects/pendulum/swing.psf", at: NOW - 7200, app: "simplicial" },
  { kind: "file", path: "/home/me/projects/other/fit.jl", at: NOW - 1800, app: "julix" },
];

async function mount(node: unknown) {
  const host = document.getElementById("r")!;
  host.innerHTML = "";
  const root = createRoot(host);
  await act(async () => root.render(node as never));
  return {
    host,
    render: (next: unknown) => act(async () => root.render(next as never)),
    unmount: () => act(async () => root.unmount()),
  };
}

test("StartRow draws icon, name, detail, title, end, and handles disabled and click", async () => {
  let clicks = 0;
  const m = await mount(
    h(StartRow, {
      icon: h("i", { className: "ic" }, "*"),
      name: "swing.psf",
      detail: "flows/swing.psf",
      title: "/lab/flows/swing.psf",
      end: h("span", null, "Open · 2 h ago"),
      onClick: () => clicks++,
    }),
  );
  const btn = m.host.querySelector<HTMLButtonElement>("button.start-rec")!;
  assert.equal(btn.getAttribute("title"), "/lab/flows/swing.psf");
  assert.equal(btn.querySelector("b")?.textContent, "swing.psf");
  assert.equal(btn.querySelector("small")?.textContent, "flows/swing.psf");
  assert.equal(btn.querySelector("em")?.textContent, "Open · 2 h ago");
  await act(async () => btn.click());
  assert.equal(clicks, 1);

  await m.render(
    h(StartRow, {
      icon: h("i", null, "*"),
      name: "locked.psf",
      detail: "flows/locked.psf",
      disabled: true,
      onClick: () => clicks++,
    }),
  );
  const disabled = m.host.querySelector<HTMLButtonElement>("button.start-rec")!;
  assert.equal(disabled.disabled, true);
  assert.equal(disabled.querySelector("em"), null, "omits empty end element");
  await act(async () => disabled.click());
  assert.equal(clicks, 1);
  await m.unmount();
});

test("StartRecent renders headings and lists per group, filters by app/hubs/hubOnly, and shows empty copy", async () => {
  const picked: string[] = [];
  const m = await mount(
    h(StartRecent, {
      app: "Simplicial",
      hubs: true,
      recent: RECENT,
      home: "/home/me",
      now: NOW,
      onRecent: (e: { path: string }) => picked.push(e.path),
    }),
  );
  const headings = [...m.host.querySelectorAll("h3.start-glab")].map((el) => el.textContent);
  assert.deepEqual(headings, ["Folders", "Hubs", "Files"]);
  const lists = [...m.host.querySelectorAll("ul.start-list")].map((ul) => ul.getAttribute("aria-label"));
  assert.deepEqual(lists, ["Folders", "Hubs", "Files"]);
  assert.equal(m.host.querySelectorAll('ul[aria-label="Files"] li').length, 1, "only this app's files");
  assert.equal(m.host.querySelector('ul[aria-label="Folders"] small')?.textContent, "~/projects/pendulum");

  await act(async () => m.host.querySelector<HTMLButtonElement>('ul[aria-label="Hubs"] button.start-rec')!.click());
  assert.deepEqual(picked, ["/home/me/hubs/tank-lab"]);

  await m.render(
    h(StartRecent, {
      app: "Malachite",
      hubs: false,
      hubOnly: true,
      recent: RECENT,
      now: NOW,
      onRecent: () => {},
    }),
  );
  assert.deepEqual(
    [...m.host.querySelectorAll("h3.start-glab")].map((el) => el.textContent),
    ["Hubs"],
    "hubOnly drops Folders and shows Hubs",
  );

  await m.render(
    h(StartRecent, {
      app: "Articula",
      hubs: false,
      recent: [],
      now: NOW,
      onRecent: () => {},
    }),
  );
  assert.equal(m.host.querySelector(".start-none")?.textContent, "Nothing opened yet: what you open shows here.");
  await m.unmount();
});

test("StartRecent shows spinner after 0.3 s, Cancel under the opening row after 2 s, and errors immediately", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let cancelled = 0;
  const opening = {
    name: "pendulum",
    path: "/home/me/projects/pendulum",
    detail: "Reading files",
    onCancel: () => cancelled++,
  };
  const m = await mount(
    h(StartRecent, {
      app: "Simplicial",
      hubs: true,
      recent: RECENT,
      home: "/home/me",
      now: NOW,
      opening,
      onRecent: () => {},
    }),
  );
  const openingLi = m.host.querySelector('ul[aria-label="Folders"] li')!;
  const openingBtn = openingLi.querySelector<HTMLButtonElement>("button.start-rec")!;
  assert.equal(openingBtn.disabled, true);
  assert.equal(openingBtn.getAttribute("aria-busy"), "true");
  assert.equal(openingLi.querySelector(".spinner"), null, "no spinner before SPIN_AFTER");
  assert.equal(openingLi.querySelector(".start-more"), null, "no Cancel before SAY_AFTER");
  assert.equal(openingBtn.querySelector("small")?.textContent, "~/projects/pendulum");

  await act(async () => t.mock.timers.tick(SPIN_AFTER));
  assert.ok(openingLi.querySelector(".spinner"), "spinner shows after SPIN_AFTER");
  assert.equal(openingBtn.querySelector("small")?.textContent, "Opening pendulum…");
  assert.equal(openingLi.querySelector(".start-more"), null, "still no Cancel before SAY_AFTER");

  await act(async () => t.mock.timers.tick(SAY_AFTER - SPIN_AFTER));
  const more = openingLi.querySelector(".start-more");
  assert.ok(more, "detail and Cancel render under the row after SAY_AFTER");
  assert.match(more.textContent ?? "", /Reading files/);
  await act(async () => more.querySelector<HTMLButtonElement>("button")!.click());
  assert.equal(cancelled, 1);

  await m.render(
    h(StartRecent, {
      app: "Simplicial",
      hubs: true,
      recent: RECENT,
      home: "/home/me",
      now: NOW,
      opening: { name: "pendulum", path: "/home/me/projects/pendulum", error: "Permission denied" },
      onRecent: () => {},
    }),
  );
  const alert = openingLi.querySelector('small[role="alert"]');
  assert.equal(alert?.textContent, "Permission denied");
  assert.equal(openingBtn.disabled, false, "rows re-enable after error");
  assert.equal(openingLi.querySelector(".start-more"), null);
  await m.unmount();
});

test("StartOpening stays silent for listed entries, delays spinner and Cancel, and reports errors immediately", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let cancelled = 0;
  const m = await mount(
    h(StartOpening, {
      app: "Simplicial",
      hubs: true,
      recent: RECENT,
      opening: { name: "pendulum", path: "/home/me/projects/pendulum" },
    }),
  );
  assert.equal(m.host.textContent, "", "listed entry is shown by StartRecent, not StartOpening");

  await m.render(
    h(StartOpening, {
      app: "Simplicial",
      hubs: true,
      recent: RECENT,
      opening: {
        name: "other",
        path: "/home/me/projects/other",
        detail: "Indexing",
        onCancel: () => cancelled++,
      },
    }),
  );
  assert.equal(m.host.textContent, "", "nothing flashes before SPIN_AFTER");

  await act(async () => t.mock.timers.tick(SPIN_AFTER));
  assert.ok(m.host.querySelector(".start-opening .spinner"));
  assert.match(m.host.querySelector(".start-opening")?.textContent ?? "", /Opening other…/);
  assert.equal(m.host.querySelector(".start-more"), null);

  await act(async () => t.mock.timers.tick(SAY_AFTER - SPIN_AFTER));
  const more = m.host.querySelector(".start-more");
  assert.ok(more);
  assert.match(more.textContent ?? "", /Indexing/);
  await act(async () => more.querySelector<HTMLButtonElement>("button")!.click());
  assert.equal(cancelled, 1);

  await m.render(
    h(StartOpening, {
      app: "Simplicial",
      hubs: true,
      recent: RECENT,
      opening: { name: "other", path: "/home/me/projects/other", error: "Folder not found" },
    }),
  );
  const err = m.host.querySelector('.start-opening.bad[role="alert"]');
  assert.ok(err);
  assert.match(err.textContent ?? "", /Couldn't open other/);
  assert.match(err.textContent ?? "", /Folder not found/);
  assert.equal(m.host.querySelector(".start-more"), null);
  await m.unmount();
});

test("Start uses the semantic headings and lists and shows non-listed openings under its keys", async () => {
  const m = await mount(
    h(Start, {
      app: "Simplicial",
      noun: "flow",
      nouns: "flows",
      hubs: true,
      recent: RECENT,
      home: "/home/me",
      now: NOW,
      opening: { name: "missing", path: "/tmp/missing", error: "Gone" },
      onOpenFolder: () => {},
      onOpenFile: () => {},
      onNew: () => {},
      onConnect: () => {},
      onRecent: () => {},
    }),
  );
  assert.deepEqual(
    [...m.host.querySelectorAll(".start-recent h3.start-glab")].map((el) => el.textContent),
    ["Folders", "Hubs", "Files"],
  );
  assert.equal(m.host.querySelectorAll(".start-recent ul.start-list").length, 3);
  assert.match(m.host.querySelector('.start-opening.bad[role="alert"]')?.textContent ?? "", /Couldn't open missing/);
  await m.unmount();
});
