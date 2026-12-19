// A click on another app's file (Morph mode, "Preview first, or straight to the app"): the setting and its rows in
// General › Other apps, and the one rule `fileClick` that `openAnywhere` follows, so no app has logic of its own.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { fileClick, openInItem } from "../src/workspace/morph.ts";
import { parseSettings, settingPatch } from "../src/workspace/settings.ts";
import { SETTINGS } from "../src/settings/settingsSchema.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true, url: "http://127.0.0.1:30473/" });
const windows: string[] = [];
dom.window.open = ((url: string) => {
  windows.push(url);
  return null;
}) as typeof dom.window.open;
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/other-apps-files-test.mjs");
await build({
  stdin: {
    contents:
      'export { openAnywhere, AppSwitcher } from "./src/workspace/index.ts"; export { GeneralSettings } from "./src/settings/Settings.tsx";',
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
  loader: { ".webp": "dataurl", ".woff2": "file", ".woff": "file", ".ttf": "file" },
});
const { openAnywhere, AppSwitcher, GeneralSettings } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

// as `paperboat app list` gives them
const apps = [
  { name: "malachite", label: "Malachite", opens: ["md"], installed: { version: "1" } },
  { name: "julix", label: "Julix", opens: ["jl"], installed: { version: "1" } },
  { name: "articula", label: "Articula", opens: ["mo"], installed: null },
  { name: "simplicial", label: "Simplicial", opens: ["psf", "pst"], views: ["pbr"], installed: { version: "1" } },
];
const self = "simplicial";

test("the setting: Preview first by default; where the other app opens keeps its key and what people chose", () => {
  assert.equal(parseSettings({}).otherFiles, "preview");
  assert.equal(parseSettings({ otherFiles: "app" }).otherFiles, "app");
  assert.equal(parseSettings({ otherFiles: "tab" }).otherFiles, "preview");
  assert.deepEqual(settingPatch("otherFiles", "app"), { otherFiles: "app" });
  assert.equal(parseSettings({ open: "window" }).open, "window", "chosen under the old name");
  assert.equal(parseSettings({ keepMinutes: 3 }).keepMinutes, 3);
});

test("a file no other app owns shows here, whatever the setting", () => {
  for (const file of ["flows/balance.psf", "notes/data.csv", "Makefile", "shot.png"])
    for (const click of ["preview", "app"] as const)
      assert.deepEqual(fileClick(file, { apps, self, click, explicit: true }), { go: "here" }, `${file} ${click}`);
});

test("another app's file: here with Open in above it, or to its app; naming the app always goes there", () => {
  const julix = apps[1];
  assert.deepEqual(fileClick("src/step.jl", { apps, self, click: "preview" }), { go: "here", app: julix });
  assert.deepEqual(fileClick("src/step.jl", { apps, self, click: "app" }), { go: "app", app: julix });
  assert.deepEqual(fileClick("src/step.jl", { apps, self, click: "preview", explicit: true }), {
    go: "app",
    app: julix,
  });
  assert.deepEqual(
    fileClick("src/step.jl", { apps, self }),
    { go: "app", app: julix },
    "an app that passes no setting",
  );
  // a results file goes by the app that wrote it
  assert.deepEqual(fileClick("run.pbr", { apps, self: "julix", click: "preview", origin: "simplicial" }), {
    go: "here",
    app: apps[3],
  });
  assert.deepEqual(fileClick("run.pbr", { apps, self: "julix", click: "preview" }), { go: "here" });
});

test("an app that isn't installed: its file shows here with today's words, and nothing offers to open it", () => {
  const words =
    "Articula draws this once it is installed (paperboat app install articula); until then Simplicial shows its text.";
  for (const o of [{ click: "preview" }, { click: "app" }, { click: "app", explicit: true }] as const)
    assert.deepEqual(fileClick("model/cart.mo", { apps, self, ...o }), { go: "here", words });
  assert.match((fileClick("cart.mo", { apps, self: "malachite" }) as { words: string }).words, /then Malachite shows/);
  assert.equal(
    openInItem("model/cart.mo", apps, self, () => {}),
    null,
  );
  assert.equal(openInItem("step.jl", apps, self, () => {})?.label, "Open in Julix");
  // a list its app already cut to the installed ones says nothing of it, and they are installed
  const cut = [{ name: "julix", label: "Julix", opens: ["jl"] }];
  assert.deepEqual(fileClick("step.jl", { apps: cut, self }), { go: "app", app: cut[0] });
});

test("openAnywhere, the one call an app makes: what shows here says why, the rest goes to its app", async () => {
  const here: unknown[][] = [],
    asked: string[] = [];
  const o = {
    apps,
    self,
    mode: "window",
    here: (...args: unknown[]) => here.push(args),
    openIn: async (app: string, p: string) => {
      asked.push(`${app} ${p}`);
      return { url: `http://127.0.0.1:30500/?open=${p}` };
    },
  };
  await openAnywhere("flows/balance.psf", { ...o, click: "preview" });
  await openAnywhere("notes/a.md", { ...o, click: "preview" });
  await openAnywhere("cart.mo", { ...o, click: "app" });
  assert.deepEqual(here[0], ["flows/balance.psf"], "its own file: as before");
  assert.deepEqual(here[1], ["notes/a.md", { go: "here", app: apps[0] }]);
  assert.match((here[2][1] as { words: string }).words, /once it is installed/);
  assert.deepEqual(asked, [], "nothing left this app");
  await openAnywhere("notes/a.md", { ...o, click: "preview", explicit: true });
  await openAnywhere("notes/b.md", { ...o, click: "app" });
  assert.deepEqual(asked, ["malachite notes/a.md", "malachite notes/b.md"]);
  assert.equal(windows.length, 2);
  assert.equal(here.length, 3);
});

test("Switch app… names the app: its recent file is handed on as explicit", async () => {
  const picked: unknown[][] = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () =>
    root.render(
      h(AppSwitcher, {
        items: [{ kind: "file", path: "notes/a.md", app: "malachite" }],
        labels: {},
        onApp: () => {},
        onFile: (...args: unknown[]) => picked.push(args),
        onClose: () => {},
      }),
    ),
  );
  await act(async () => {
    host.ownerDocument.querySelector<HTMLElement>('[role="option"]')!.click();
  });
  assert.deepEqual(picked, [["notes/a.md", { explicit: true }]]);
  await act(async () => root.unmount());
});

/** General, drawn: its "Other apps" rows by name, and each row's choices with the one checked. `preview`: the app
 *  says it has the preview. */
async function general(settings: unknown, preview = true) {
  const host = document.getElementById("r")!,
    root = createRoot(host),
    set: unknown[][] = [];
  const draw = (v: unknown) =>
    act(async () =>
      root.render(h(GeneralSettings, { settings: parseSettings(v), set: (...a: unknown[]) => set.push(a), preview })),
    );
  await draw(settings);
  const rows = () => {
    const section = [...host.querySelectorAll(".settings-section")].find(
      (s) => s.querySelector("h3")?.textContent === "Other apps",
    )!;
    return [...section.querySelectorAll(".set-row")].map((r) => ({
      name: r.querySelector(".sl b")!.textContent,
      hint: r.querySelector(".sl small")!.textContent,
      choices: [...r.querySelectorAll('[role="radio"]')].map(
        (b) => `${b.textContent}${b.getAttribute("aria-checked") === "true" ? " ✓" : ""}`,
      ),
    }));
  };
  return { host, root, rows, set, draw };
}

test("General › Other apps in an app without the preview: no row for the click, and its key is left alone", async () => {
  const { host, root, rows, set } = await general({ otherFiles: "app" }, false);
  assert.deepEqual(
    rows().map((r) => r.name),
    ["Where the other app opens", "Keep the previous app running"],
  );
  assert.doesNotMatch(host.textContent!, /another app's file|Preview first|Straight to the app/);
  const where = host.querySelector('[role="radiogroup"][aria-label="Where the other app opens"]')!;
  await act(async () => where.querySelectorAll<HTMLElement>("button")[1].click());
  assert.deepEqual(set, [["open", "window"]]);
  await act(async () => root.unmount());
});

test("General › Other apps: three rows, in the order things happen, each hint saying what is chosen", async () => {
  const { root, rows, draw } = await general({ open: "window" });
  assert.deepEqual(
    rows().map((r) => [r.name, r.choices]),
    [
      ["When you click another app's file", ["Preview first ✓", "Straight to the app"]],
      ["Where the other app opens", ["In this window", "In a new window ✓"]],
      ["Keep the previous app running", []],
    ],
  );
  assert.match(rows()[0].hint!, /Some apps allow edits in text previews; others show read-only previews/);
  assert.match(SETTINGS.find((s) => s.key === "otherFiles")?.hint ?? "", /Some apps allow edits in text previews/);
  assert.match(rows()[1].hint!, /gets its own window/);
  await draw({ otherFiles: "app" });
  assert.match(rows()[0].hint!, /opens at once/);
  assert.match(rows()[1].hint!, /turns into the other app/);
  assert.match(rows()[2].hint!, /switching back is quick\. 0 stops it at once/);
  await act(async () => root.unmount());
});

test("the picture cards are radio groups like the Theme's: names, one Tab stop, the art hidden", async () => {
  const { host, root, set } = await general({});
  for (const name of ["Theme", "When you click another app's file", "Where the other app opens"]) {
    const group = host.querySelector(`[role="radiogroup"][aria-label="${name}"]`)!;
    assert.ok(group.classList.contains("theme-choices"), `${name} shares the cards' code`);
    const cards = [...group.querySelectorAll('[role="radio"]')];
    assert.deepEqual(
      cards.map((b) => b.getAttribute("tabindex")),
      cards.map((b) => (b.getAttribute("aria-checked") === "true" ? "0" : "-1")),
      name,
    );
    for (const card of cards) {
      assert.equal(card.querySelector("svg.thumb")!.getAttribute("aria-hidden"), "true");
      assert.ok(card.textContent, "its name is its words");
    }
  }
  const click = host.querySelector('[role="radiogroup"][aria-label="When you click another app\'s file"]')!;
  await act(async () => click.querySelectorAll<HTMLElement>("button")[1].click());
  assert.deepEqual(set, [["otherFiles", "app"]]);
  await act(async () => root.unmount());
});
