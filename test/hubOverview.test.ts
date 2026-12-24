// Unit and jsdom tests for HubOverview, HubFileTypes, HubRecentModifications, and HubButton (paperboat-ui#514).
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { hubStatus } from "../src/hub/hubModel.ts";
import {
  computePieSlices,
  disambiguateRecentPaths,
  HUB_FILE_CATEGORIES,
  type HubRecentModification,
} from "../src/hub/hubOverviewModel.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });

const out = path.join(import.meta.dirname, "../node_modules/.cache/hub-overview-test.mjs");
await build({
  stdin: {
    contents:
      'export { HubOverview, HubFileTypes, HubRecentModifications, HubButton } from "./src/hub/index.ts"; export { Dialog } from "./src/dialogs/Dialog.tsx";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});

const { HubOverview, HubFileTypes, HubRecentModifications, HubButton, Dialog } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("computePieSlices: emits non-zero slices only, handles 100% single category and empty hub", () => {
  const empty = computePieSlices({ notes: 0, models: 0, runs: 0, media: 0, others: 0 });
  assert.equal(empty.total, 0);
  assert.equal(empty.empty, true);
  assert.deepEqual(empty.slices, []);

  const single = computePieSlices({ notes: 0, models: 15, runs: 0, media: 0, others: 0 });
  assert.equal(single.total, 15);
  assert.equal(single.empty, false);
  assert.equal(single.slices.length, 1);
  assert.equal(single.slices[0].category, "models");
  assert.equal(single.slices[0].fullCircle, true);
  assert.equal(single.slices[0].percentage, 100);

  const partial = computePieSlices({ notes: 10, models: 0, runs: 30, media: 0, others: -5 });
  assert.equal(partial.total, 40);
  assert.equal(partial.empty, false);
  assert.deepEqual(
    partial.slices.map((s) => [s.category, s.count, s.fullCircle]),
    [
      ["notes", 10, false],
      ["runs", 30, false],
    ],
  );
  assert.ok(Math.abs(partial.slices[0].endAngle - partial.slices[1].startAngle) < 1e-9);
  assert.equal(partial.slices[1].largeArc, true);
});

test("disambiguateRecentPaths: sorts a copy newest first and tells apart files with the same name", () => {
  const items: HubRecentModification[] = [
    { path: "a/notes/overview.md", modifiedAt: "2026-12-21T10:00:00Z" },
    { path: "models/tank.mo", modifiedAt: "2026-12-21T09:00:00Z" },
    { path: "b/notes/overview.md", modifiedAt: "2026-12-21T12:00:00Z" },
    { path: "overview.md", modifiedAt: "2026-12-21T08:00:00Z" },
    { path: "README.md", modifiedAt: "2026-12-21T07:00:00Z" },
  ];
  const before = items.map((i) => i.path);
  const out = disambiguateRecentPaths(items);
  assert.deepEqual(
    out.map((r) => [r.path, r.name, r.detail]),
    [
      ["b/notes/overview.md", "overview.md", "b/notes"],
      ["a/notes/overview.md", "overview.md", "a/notes"],
      ["models/tank.mo", "tank.mo", "models"],
      ["overview.md", "overview.md", ""], // at the root: no folder to show
      ["README.md", "README.md", ""],
    ],
  );
  assert.deepEqual(
    items.map((i) => i.path),
    before,
    "the caller's list is left as it was",
  );
});

test("disambiguateRecentPaths: one row per path, at its latest change", () => {
  const out = disambiguateRecentPaths([
    { path: "notes/spec.md", modifiedAt: "2026-12-20T09:00:00Z" },
    { path: "runs/r1.csv", modifiedAt: new Date("2026-12-21T09:00:00Z") },
    { path: "notes/spec.md", modifiedAt: new Date("2026-12-21T11:00:00Z").getTime() },
    { path: "notes/spec.md", modifiedAt: "2026-12-19T09:00:00Z" },
    { path: "todo.md", modifiedAt: "2026-12-21T08:00:00Z" },
    { path: "todo.md", modifiedAt: "2026-12-21T07:00:00Z" },
  ]);
  assert.deepEqual(
    out.map((r) => [r.path, new Date(r.modifiedAt).toISOString(), r.detail]),
    [
      ["notes/spec.md", "2026-12-21T11:00:00.000Z", "notes"],
      ["runs/r1.csv", "2026-12-21T09:00:00.000Z", "runs"],
      // the same file twice is not two files with one name: no folder to tell them apart by
      ["todo.md", "2026-12-21T08:00:00.000Z", ""],
    ],
  );
});

test("disambiguateRecentPaths: a path with backslashes and the same path with slashes are one file", () => {
  const out = disambiguateRecentPaths([
    { path: "notes/spec.md", modifiedAt: "2026-12-20T09:00:00Z" },
    { path: "notes\\spec.md", modifiedAt: "2026-12-21T09:00:00Z" },
    { path: "./notes/spec.md", modifiedAt: "2026-12-19T09:00:00Z" },
    { path: "runs/spec.md", modifiedAt: "2026-12-18T09:00:00Z" },
  ]);
  assert.deepEqual(
    out.map((r) => [r.path, r.name, r.detail]),
    [
      ["notes\\spec.md", "spec.md", "notes"], // the caller's own path of the latest change: what onOpen is given
      ["runs/spec.md", "spec.md", "runs"],
    ],
  );
});

test("disambiguateRecentPaths: a time that is no time is the oldest, and loses to a real one", () => {
  const out = disambiguateRecentPaths([
    { path: "broken.md", modifiedAt: "not a time" },
    { path: "kept.md", modifiedAt: "2026-12-21T07:00:00Z" },
    { path: "kept.md", modifiedAt: "" },
    { path: "also-broken.md", modifiedAt: Number.NaN },
  ]);
  assert.deepEqual(
    out.map((r) => r.path),
    ["kept.md", "broken.md", "also-broken.md"],
    "valid times first; the rest keep the caller's order",
  );
  assert.equal(new Date(out[0].modifiedAt).toISOString(), "2026-12-21T07:00:00.000Z");
});

async function mount(node: unknown) {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () => root.render(node as never));
  return {
    host,
    render: (next: unknown) => act(async () => root.render(next as never)),
    unmount: () => act(async () => root.unmount()),
  };
}

test("HubFileTypes renders legend counts for all 5 categories, handles empty, 100%, and unavailable", async () => {
  const m = await mount(h(HubFileTypes, { counts: { notes: 10, models: 0, runs: 5, media: 0, others: 2 } }));
  const items = [...m.host.querySelectorAll(".pb-hub-legend-item")];
  assert.equal(items.length, HUB_FILE_CATEGORIES.length);
  assert.deepEqual(
    items.map((el) => [
      el.querySelector(".pb-hub-legend-name")?.textContent,
      el.querySelector(".pb-hub-legend-count")?.textContent,
    ]),
    [
      ["Notes", "10"],
      ["Models", "0"],
      ["Runs", "5"],
      ["Media", "0"],
      ["Others", "2"],
    ],
  );
  // Zero-count categories emit no SVG slice
  assert.deepEqual(
    [...m.host.querySelectorAll(".pb-hub-pie [data-category]")].map((el) => el.getAttribute("data-category")),
    ["notes", "runs", "others"],
  );

  // Single 100% category renders a clean <circle>
  await m.render(h(HubFileTypes, { counts: { notes: 0, models: 8, runs: 0, media: 0, others: 0 } }));
  assert.equal(m.host.querySelectorAll(".pb-hub-pie circle[data-category='models']").length, 1);

  // Empty hub renders neutral outline and 0 in all legend rows
  await m.render(h(HubFileTypes, { counts: { notes: 0, models: 0, runs: 0, media: 0, others: 0 } }));
  assert.equal(m.host.querySelectorAll(".pb-hub-pie [data-category]").length, 0);
  assert.equal(m.host.querySelectorAll(".pb-hub-pie circle").length, 1);
  assert.match(m.host.querySelector(".pb-hub-empty-note")?.textContent ?? "", /No files/);

  // Unavailable state uses .detail-text.failed
  await m.render(h(HubFileTypes, { state: "unavailable", error: "Index offline" }));
  const failed = m.host.querySelector(".detail-text.failed");
  assert.equal(failed?.textContent, "Index offline");
  await m.unmount();
});

test("a change from another year shows its year; the aria-label has the full date for every row", async () => {
  const now = new Date("2026-12-21T16:00:00Z");
  const m = await mount(
    h(HubRecentModifications, {
      now,
      items: [
        { path: "notes/today.md", modifiedAt: "2026-12-21T12:00:00Z" },
        { path: "notes/last-week.md", modifiedAt: "2026-12-14T12:00:00Z" },
        { path: "notes/last-year.md", modifiedAt: "2025-12-18T12:00:00Z" },
      ],
    }),
  );
  const row = (name: string) =>
    [...m.host.querySelectorAll<HTMLElement>(".pb-hub-recent-row")].find((r) => r.title === `notes/${name}.md`)!;
  const shown = (name: string) => row(name).querySelector("time")!.textContent!;
  assert.equal(shown("last-week"), "14 Dec", "this year: day and month");
  assert.equal(shown("last-year"), "18 Dec 2025", "another year: this year's style with the year added");
  assert.ok(!/2026|2025/.test(shown("today")), "today is a time");
  const label = (name: string) => row(name).getAttribute("aria-label")!;
  assert.ok(label("last-year").startsWith("notes/last-year.md, modified ") && label("last-year").includes("2025"));
  assert.ok(label("last-week").includes("2026"), "the full date, not the short one");
  assert.ok(label("today").includes("today"), "and today says so");
  assert.equal(row("today").getAttribute("role"), "group", "a row that opens nothing has a role to carry its label");
  await m.unmount();
});

// paperboat-ui#522
test("until its data comes the overview spins: it does not say the hub is empty", async () => {
  const m = await mount(h(HubOverview, {}));
  const spinning = () => m.host.querySelectorAll('[role="status"][aria-label="reading hub overview"]').length;
  assert.equal(spinning(), 2);
  assert.equal(m.host.textContent, "File typesRecent modifications");
  await m.render(h(HubOverview, { counts: { notes: 0, models: 0, runs: 0, media: 0, others: 0 }, recent: [] }));
  assert.equal(spinning(), 0);
  assert.match(m.host.textContent ?? "", /0 files/);
  assert.match(m.host.textContent ?? "", /No recent modifications/);
  // a failure is said, not waited on
  await m.render(h(HubOverview, { error: "Hub disconnected" }));
  assert.equal(spinning(), 0);
  await m.unmount();
});

test("HubFileTypes prints big counts with thousands set apart, as the rest of the kit does", async () => {
  const m = await mount(
    h(HubFileTypes, { counts: { notes: 1234, models: 0, runs: 1_000_000_000, media: 5, others: 1234 } }),
  );
  assert.equal(m.host.querySelector(".detail-count")?.textContent, "1,000,002,473 files");
  assert.deepEqual(
    [...m.host.querySelectorAll(".pb-hub-legend-count")].map((el) => el.textContent),
    ["1,234", "0", "1,000,000,000", "5", "1,234"],
  );
  assert.match(
    m.host.querySelector(".pb-hub-pie")?.getAttribute("aria-label") ?? "",
    /^File types: 1,234 notes, 0 models, 1,000,000,000 runs, 5 media, 1,234 others$/,
  );
  await m.render(h(HubFileTypes, { counts: { notes: 1, models: 0, runs: 0, media: 0, others: 0 } }));
  assert.equal(m.host.querySelector(".detail-count")?.textContent, "1 file");
  await m.unmount();
});

test("HubRecentModifications lists newest first, one row per file, exposes full path, and triggers open callbacks", async () => {
  const opened: string[] = [];
  const now = new Date("2026-12-21T16:00:00Z");
  const m = await mount(
    h(HubRecentModifications, {
      now,
      onOpenFile: (item: HubRecentModification) => opened.push(item.path),
      items: [
        { path: "beta/notes/spec.md", modifiedAt: "2026-12-20T12:00:00Z" },
        { path: "alpha/notes/spec.md", modifiedAt: "2026-12-21T15:00:00Z" },
        { path: "beta/notes/spec.md", modifiedAt: "2026-12-18T12:00:00Z" },
      ],
    }),
  );
  const rows = [...m.host.querySelectorAll<HTMLButtonElement>(".pb-hub-recent-row")];
  assert.equal(rows.length, 2, "beta/notes/spec.md is listed once");
  assert.equal(m.host.querySelector(".detail-count")?.textContent, "2");
  assert.equal(rows[0].getAttribute("title"), "alpha/notes/spec.md");
  assert.match(rows[0].getAttribute("aria-label") ?? "", /^alpha\/notes\/spec\.md/);
  assert.equal(rows[0].querySelector(".pb-hub-recent-path")?.textContent, "alpha/notes");
  assert.equal(rows[1].querySelector(".pb-hub-recent-path")?.textContent, "beta/notes");
  assert.ok(rows[0].querySelector("time")?.textContent);
  assert.equal(
    rows[1].querySelector("time")?.getAttribute("datetime"),
    "2026-12-20T12:00:00.000Z",
    "its latest change",
  );

  await act(async () => rows[1].click());
  assert.deepEqual(opened, ["beta/notes/spec.md"]);

  await m.render(h(HubRecentModifications, { items: [] }));
  assert.match(m.host.textContent ?? "", /No recent modifications/);

  await m.render(h(HubOverview, { state: "unavailable", error: "Hub disconnected" }));
  assert.equal(m.host.querySelectorAll(".detail-text.failed").length, 2);
  await m.unmount();
});

test("HubButton renders all states and suppresses peek on managerOpen, click, and Escape", async () => {
  const picked: string[] = [];
  let clicks = 0;
  const recentHubs = [
    { id: "1", name: "tank-lab", place: "local" as const, path: "~/hubs/tank-lab", connectedAt: "2025-12-18T10:00:00" },
    {
      id: "2",
      name: "lab-remote",
      place: "remote" as const,
      address: "hub.example.org:4100",
      connectedAt: "2025-12-17T10:00:00",
    },
  ];
  const m = await mount(
    h(HubButton, {
      hub: null,
      recentHubs,
      onClick: () => clicks++,
      onSelectRecent: (item: { id: string }) => picked.push(item.id),
    }),
  );
  const btn = () => m.host.querySelector<HTMLButtonElement>(".pb-hub-pill")!;
  assert.equal(btn().textContent, "connect");
  assert.ok(btn().querySelector("svg.pb-icon.line"));

  // Focus opens peek
  await act(async () => btn().dispatchEvent(new dom.window.FocusEvent("focusin", { bubbles: true })));
  assert.ok(m.host.querySelector(".pb-hub-peek"), "focus opens Recently connected hubs peek");
  assert.match(m.host.querySelector(".pb-hub-peek-head")?.textContent ?? "", /Recently connected hubs/);
  const whens = [...m.host.querySelectorAll(".pb-hub-peek-when")].map((e) => e.textContent);
  assert.deepEqual(whens, ["18 Dec", "17 Dec"], "when each was connected");
  // a screen reader gets the list from the pill: what it controls, and its heading as the pill's description
  const tied = (attr: string) => dom.window.document.getElementById(btn().getAttribute(attr) ?? "");
  // compared as a boolean: a failing assert.equal prints both nodes in full, and never ends
  assert.ok(tied("aria-controls") === m.host.querySelector(".pb-hub-peek"), "the pill controls the list");
  assert.equal(tied("aria-describedby")?.textContent, "Recently connected hubs");

  // Escape in the pill closes and suppresses peek
  await act(async () => btn().dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  assert.equal(m.host.querySelector(".pb-hub-peek"), null);
  assert.equal(btn().hasAttribute("aria-controls"), false, "nothing tied while no list shows");
  assert.equal(btn().hasAttribute("aria-describedby"), false);

  // Blur resets suppression, then focus re-opens, then click suppresses
  await act(async () => btn().dispatchEvent(new dom.window.FocusEvent("focusout", { bubbles: true })));
  await act(async () => btn().dispatchEvent(new dom.window.FocusEvent("focusin", { bubbles: true })));
  assert.ok(m.host.querySelector(".pb-hub-peek"));
  await act(async () => btn().click());
  assert.equal(clicks, 1);
  assert.equal(m.host.querySelector(".pb-hub-peek"), null);

  // Selecting recent item works
  await act(async () => btn().dispatchEvent(new dom.window.FocusEvent("focusout", { bubbles: true })));
  await act(async () => btn().dispatchEvent(new dom.window.FocusEvent("focusin", { bubbles: true })));
  const recentBtn = m.host.querySelector<HTMLButtonElement>(".pb-hub-peek-row.is-interactive")!;
  await act(async () => recentBtn.click());
  assert.deepEqual(picked, ["1"]);

  // the pill says whether the manager it opens is open; one that opens none says nothing
  assert.equal(btn().hasAttribute("aria-expanded"), false);
  await m.render(h(HubButton, { hub: null, recentHubs, managerOpen: false }));
  assert.equal(btn().getAttribute("aria-expanded"), "false");

  // managerOpen suppresses peek
  await m.render(h(HubButton, { hub: null, recentHubs, managerOpen: true }));
  assert.equal(btn().getAttribute("aria-expanded"), "true");
  await act(async () => btn().dispatchEvent(new dom.window.FocusEvent("focusin", { bubbles: true })));
  assert.equal(m.host.querySelector(".pb-hub-peek"), null);

  // Local, local missing-folder warning, and remote states
  await m.render(h(HubButton, { hub: { id: "1", name: "tank-lab", place: "local", path: "~/hubs/tank-lab" } }));
  assert.equal(btn().textContent, "tank-lab·local");
  assert.equal(btn().classList.contains("is-missing"), false);

  const oldRig = { id: "1", name: "old-rig", place: "local" as const, path: "~/hubs/old-rig" };
  await m.render(h(HubButton, { hub: oldRig, missing: true }));
  assert.equal(btn().classList.contains("is-missing"), true);
  assert.equal(btn().querySelector(".pb-hub-pill-name")?.textContent, "old-rig");
  assert.equal(btn().querySelector(".pb-hub-pill-place")?.textContent, "local");
  // the pill says it in the well's words
  const words = hubStatus({ ...oldRig, missing: true })?.text;
  assert.equal(words, "can't find the folder");
  assert.equal(btn().querySelector(".pb-hub-pill-status.is-missing")?.textContent, words);
  // the spoken name holds the words shown, together and in order; the folder comes after them
  assert.equal(btn().getAttribute("aria-label"), `old-rig · local · ${words} (~/hubs/old-rig)`);
  assert.equal(btn().getAttribute("title"), btn().getAttribute("aria-label"));

  // Focus-triggered peek stays suppressed when Hub Manager dialog closes and returns focus to HubButton
  await m.render(h("div", null, h(HubButton, { hub: null, recentHubs, managerOpen: false })));
  await act(async () => {
    btn().focus();
    btn().dispatchEvent(new dom.window.FocusEvent("focusin", { bubbles: true }));
  });
  assert.ok(m.host.querySelector(".pb-hub-peek"), "focus opens peek initially");
  await act(async () => btn().click());
  await m.render(
    h(
      "div",
      null,
      h(HubButton, { hub: null, recentHubs, managerOpen: true }),
      h(Dialog, { title: "Hub Manager", onClose: () => {} }, "body"),
    ),
  );
  await act(async () => btn().dispatchEvent(new dom.window.FocusEvent("focusout", { bubbles: true })));
  assert.equal(m.host.querySelector(".pb-hub-peek"), null);
  // Closing Dialog unmounts Dialog -> useFocusReturn focuses HubButton synchronously before effects run
  await m.render(h("div", null, h(HubButton, { hub: null, recentHubs, managerOpen: false })));
  await act(async () => btn().dispatchEvent(new dom.window.FocusEvent("focusin", { bubbles: true })));
  assert.equal(m.host.querySelector(".pb-hub-peek"), null, "peek stays suppressed on focus return after dialog close");

  await m.render(
    h(HubButton, {
      hub: {
        id: "r1",
        name: "lab-cluster",
        place: "remote",
        path: "hub.example.org:4100",
        address: "hub.example.org:4100",
        remoteStatus: "unavailable",
      },
    }),
  );
  assert.ok(btn().querySelector(".pb-hub-pill-divider"));
  assert.equal(btn().querySelector(".pb-hub-pill-bad")?.textContent, "!");
  assert.match(btn().getAttribute("aria-label") ?? "", /unavailable/);

  await m.render(
    h(HubButton, {
      hub: {
        id: "r2",
        name: "lab-cluster",
        place: "remote",
        path: "hub.example.org:4100",
        address: "hub.example.org:4100",
        remoteStatus: "connecting",
      },
    }),
  );
  assert.ok(btn().querySelector(".spinner"));
  await m.unmount();
});

test("HubButton leaves Escape to the page unless the focus is in the pill or its peek", async () => {
  const recentHubs = [{ id: "1", name: "tank-lab", place: "local" as const, path: "~/hubs/tank-lab" }];
  const m = await mount(
    h("div", null, h(HubButton, { hub: null, recentHubs }), h("input", { id: "elsewhere", "aria-label": "Elsewhere" })),
  );
  const wrap = () => m.host.querySelector<HTMLElement>(".pb-hub-pill-wrap")!;
  const peekShown = () => !!m.host.querySelector(".pb-hub-peek");
  const heard: KeyboardEvent[] = [];
  const hear = (e: Event) => heard.push(e as KeyboardEvent);
  document.addEventListener("keydown", hear);
  const pressEscape = async (from: Element) => {
    const e = new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    await act(async () => from.dispatchEvent(e));
    return e;
  };

  // the pointer rests on the pill: the peek is open, and the focus is in an input elsewhere
  await act(async () =>
    wrap().dispatchEvent(new dom.window.MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body })),
  );
  assert.equal(peekShown(), true, "hover opens the peek");
  const away = await pressEscape(m.host.querySelector("#elsewhere")!);
  assert.equal(heard.length, 1, "the page heard the Escape");
  assert.equal(away.defaultPrevented, false, "and it was left as it was");
  assert.equal(peekShown(), true, "the peek is not the focus's to close");

  // the focus in the pill: the peek takes the Escape
  const inside = await pressEscape(m.host.querySelector(".pb-hub-pill")!);
  assert.equal(peekShown(), false, "Escape closes the peek");
  assert.equal(inside.defaultPrevented, true, "the peek took it");
  assert.equal(heard.length, 1, "and the page did not hear it");

  document.removeEventListener("keydown", hear);
  await m.unmount();
});
