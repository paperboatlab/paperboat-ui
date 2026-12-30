// ChoiceList and Dialog's foot (paperboat-ui#223): the rows Malachite's hub question, Remove from the list, Add to this
// hub… and the template picker drew, and MakePackageDialog's files, written once. Driven in jsdom.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/choice-list-test.mjs");
await build({
  stdin: {
    contents: 'export { ChoiceList, Dialog, Key } from "./src/index.ts";',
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
});
const { ChoiceList, Dialog, Key } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function mount(el: unknown) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () => root.render(el as never));
  const fire = (target: Element, type: string, init: Record<string, unknown> = {}) =>
    act(async () => {
      target.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true, ...init }));
    });
  return { host, root, fire, done: () => act(async () => root.unmount()) };
}

const ROWS = [
  { key: "control", head: "control 0.3.1", sub: "a toolkit · unverified", note: "Native code: it runs as you." },
  { key: "labnotes", head: "labnotes 1.0.0", sub: "templates · unverified" },
];

test("stack, multiple: a list of boxes, the name in bold over its muted line, a note under a row; a press flips it", async () => {
  const flipped: string[] = [];
  const d = await mount(
    h(ChoiceList, {
      label: "Its packages",
      multiple: true,
      rows: ROWS,
      chosen: ["control"],
      onChoose: (k: string) => flipped.push(k),
      className: "hub-question-list",
    }),
  );
  const list = d.host.querySelector("ul")!;
  assert.match(list.className, /^choice-list stack hub-question-list$/);
  assert.equal(list.getAttribute("role"), null, "boxes: a list, not a radio group");
  assert.equal(list.getAttribute("aria-label"), "Its packages");
  const items = [...list.querySelectorAll("li")];
  assert.deepEqual(
    items.map((li) => [li.querySelector("b")!.textContent, li.querySelector("small")!.textContent]),
    [
      ["control 0.3.1", "a toolkit · unverified"],
      ["labnotes 1.0.0", "templates · unverified"],
    ],
  );
  assert.deepEqual(
    [...list.querySelectorAll<HTMLInputElement>("input")].map((i) => [i.type, i.checked]),
    [
      ["checkbox", true],
      ["checkbox", false],
    ],
  );
  assert.equal(items[0].querySelector("label + p.choice-note")?.textContent, "Native code: it runs as you.");
  await d.fire(items[1].querySelector("input")!, "click");
  assert.deepEqual(flipped, ["labnotes"]);
  await d.done();
});

test("stack, single, with a find well: the well over the list (its name, Enter), radios in one group", async () => {
  const said: string[] = [];
  const d = await mount(
    h(ChoiceList, {
      label: "Packages you have",
      rows: ROWS,
      chosen: "labnotes",
      onChoose: (k: string) => said.push(`choose ${k}`),
      find: {
        value: "",
        onChange: (v: string) => said.push(`find ${v}`),
        label: "Find a package",
        onEnter: () => said.push("enter"),
      },
    }),
  );
  const well = d.host.firstElementChild as HTMLElement;
  assert.match(well.className, /\bwell ask\b/);
  assert.equal(well.nextElementSibling?.tagName, "UL", "the well, then the list: both the dialog's own children");
  const input = well.querySelector("input")!;
  assert.equal(input.getAttribute("aria-label"), "Find a package");
  assert.equal(input.placeholder, "Find a package");
  await act(async () => {
    input.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  const list = d.host.querySelector("ul")!;
  assert.equal(list.getAttribute("role"), "radiogroup");
  const radios = [...list.querySelectorAll<HTMLInputElement>("input")];
  assert.deepEqual(
    radios.map((r) => [r.type, r.checked]),
    [
      ["radio", false],
      ["radio", true],
    ],
  );
  assert.equal(radios[0].name, radios[1].name);
  await d.fire(radios[0], "click");
  assert.deepEqual(said, ["enter", "choose control"]);
  await d.done();
});

test("line: one line a row, the icon, the name and its line; a row nothing takes greyed and never ticked; groups under heads", async () => {
  const d = await mount(
    h(ChoiceList, {
      label: "Files",
      multiple: true,
      look: "line",
      groupIcon: "folder",
      chosen: ["lib/tank.pss", "data/flow.csv"],
      onChoose: () => {},
      rows: [
        { key: "lib/tank.pss", head: "tank.pss", sub: "Subsystems", icon: "file", group: "lib", title: "lib/tank.pss" },
        { key: "top.pss", head: "top.pss", sub: "Subsystems", icon: "file", group: "" },
        {
          key: "data/flow.csv",
          head: "flow.csv",
          sub: "nothing takes .csv",
          icon: "file",
          group: "data",
          disabled: true,
        },
      ],
    }),
  );
  const list = d.host.querySelector(".choice-list")!;
  assert.match(list.className, /\bline\b/);
  const sets = [...list.querySelectorAll(".choice-set")];
  assert.deepEqual(
    sets.map((s) => [
      s.getAttribute("role"),
      s.getAttribute("aria-label"),
      s.querySelector(".choice-group")?.textContent ?? null,
      [...s.querySelectorAll(".choice-head")].map((b) => b.textContent),
    ]),
    [
      ["group", "lib", "lib", ["tank.pss"]],
      ["group", "Files", null, ["top.pss"]],
      ["group", "data", "data", ["flow.csv"]],
    ],
  );
  assert.ok(sets[0].querySelector(".choice-group .pb-icon"), "the group's icon before its head");
  const rows = [...list.querySelectorAll<HTMLLabelElement>(".choice-row")];
  assert.equal(rows[0].title, "lib/tank.pss");
  assert.ok(rows[0].querySelector(".pb-icon"));
  assert.match(rows[2].className, /\bnone\b/);
  const box = rows[2].querySelector("input")!;
  assert.equal(box.disabled, true);
  assert.equal(box.checked, false, "chosen, but nothing takes it");
  await d.done();
});

test("pick: one chosen, no radio shown, the chosen row on; a double-click picks it", async () => {
  const picked: string[] = [];
  const d = await mount(
    h(ChoiceList, {
      label: "Templates",
      look: "pick",
      groupIcon: "package",
      chosen: "fit",
      onChoose: () => {},
      onPick: (k: string) => picked.push(k),
      rows: [
        { key: "run", head: "Run log", sub: "run-log.md", icon: "file", group: "labnotes" },
        { key: "fit", head: "Fit report", sub: "fit-report.md", icon: "file", group: "labnotes" },
      ],
    }),
  );
  const list = d.host.querySelector(".choice-list")!;
  assert.equal(list.getAttribute("role"), "radiogroup");
  const rows = [...list.querySelectorAll(".choice-row")];
  assert.deepEqual(
    rows.map((r) => /\bon\b/.test(r.className)),
    [false, true],
  );
  await d.fire(rows[0], "dblclick");
  assert.deepEqual(picked, ["run"]);
  await d.done();
});

test("onEnter: Enter on a focused row (its radio, once clicked) hands that row on, as Next… would (paperboat-ui#234, malachite#234)", async () => {
  const entered: string[] = [];
  const d = await mount(
    h(ChoiceList, {
      label: "Templates",
      look: "pick",
      chosen: "fit",
      onChoose: () => {},
      onEnter: (k: string) => entered.push(k),
      rows: [
        { key: "run", head: "Run log", sub: "run-log.md" },
        { key: "fit", head: "Fit report", sub: "fit-report.md" },
        { key: "none", head: "Nothing", disabled: true },
      ],
    }),
  );
  const inputs = [...d.host.querySelectorAll<HTMLInputElement>(".choice-row input")];
  const key = (el: Element, k: string) =>
    act(async () => {
      el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    });
  inputs[0].focus();
  await key(inputs[0], "Enter");
  await key(inputs[1], "Enter");
  await key(inputs[1], "a");
  assert.deepEqual(entered, ["run", "fit"]);
  await d.done();
  // a list of boxes takes no onEnter: Enter there stays the dialog's
  const ticked: string[] = [];
  const m = await mount(
    h(ChoiceList, {
      label: "Its packages",
      multiple: true,
      rows: ROWS,
      chosen: [],
      onChoose: () => {},
      onEnter: (k: string) => ticked.push(k),
    }),
  );
  await key(m.host.querySelector(".choice-row input")!, "Enter");
  assert.deepEqual(ticked, []);
  await m.done();
});

test("Dialog's foot: a muted line at the keys' left, before them; on its own too", async () => {
  let d = await mount(
    h(Dialog, {
      title: "Make a package",
      onClose: () => {},
      foot: "paperboat package make",
      actions: h(Key, {}, "Cancel"),
    }),
  );
  const actions = d.host.querySelector(".dialog-actions")!;
  assert.equal(actions.firstElementChild?.className, "dialog-foot");
  assert.equal(actions.firstElementChild?.textContent, "paperboat package make");
  assert.equal(actions.lastElementChild?.textContent, "Cancel");
  await d.done();
  d = await mount(h(Dialog, { title: "A note", onClose: () => {}, foot: "3 templates" }));
  assert.equal(d.host.querySelector(".dialog-actions .dialog-foot")?.textContent, "3 templates");
  await d.done();
  d = await mount(h(Dialog, { title: "None", onClose: () => {} }));
  assert.equal(d.host.querySelector(".dialog-actions"), null);
  await d.done();
});

test("the CSS: the foot takes what the keys leave; each look as the dialogs drew it", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../src/theme/parts.css"), "utf8");
  assert.match(css, /\.dialog-foot \{ flex: 1 1 0; min-width: 6em; align-self: center; color: var\(--text-muted\); \}/);
  assert.match(css, /\.choice-list\.stack \{ list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; \}/);
  assert.match(css, /\.choice-list\.line \.choice-set \.choice-row \{ padding-left: 22px; \}/);
  assert.match(
    css,
    /\.choice-list\.pick \.choice-row input \{ position: absolute; opacity: 0; pointer-events: none; \}/,
  );
  assert.match(css, /\.choice-list\.pick \.choice-row\.on \{\s*background: color-mix/);
});
