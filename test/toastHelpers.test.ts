// The two toasts every app writes the same (paperboat-ui#174): "Couldn't do that" with the error's words, and
// "… copied" after the clipboard took a text. Pure builders, and useToasts' fail and copy driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { type Details, onDetails } from "../src/feedback/details.ts";
import { copiedToast, failedToast } from "../src/feedback/toastModel.ts";
import type { useToasts as UseToasts } from "../src/feedback/Toasts.tsx";
import type { FileHistory as History } from "../src/files/history.ts";
const dom = new JSDOM("<!doctype html><div id=r></div>");
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  getComputedStyle: dom.window.getComputedStyle,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/toast-helpers-test.mjs");
await build({
  stdin: {
    contents:
      'export { useToasts, Toasts, Notifications } from "./src/feedback/Toasts.tsx"; export { DocsScope } from "./src/help/HelpScope.tsx"; export { kitToast } from "./src/feedback/catalogue.ts"; export { FileHistory } from "./src/files/history.ts";',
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
const kit = await import(pathToFileURL(out).href);
const { useToasts, FileHistory }: { useToasts: typeof UseToasts; FileHistory: typeof History } = kit;
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("a failure of several lines: the toast has the first, and Details all of it", () => {
  const all = "\nrig-tools was not installed: make failed (exit 1):\nERROR: no compiler\n";
  const { actions, ...said } = failedToast(new Error(all), "Couldn't install it");
  assert.deepEqual(said, {
    title: "Couldn't install it",
    detail: "rig-tools was not installed: make failed (exit 1)",
    state: "failed",
  });
  const opened: Details[] = [];
  const stop = onDetails((d) => void opened.push(d));
  assert.deepEqual(
    actions?.map((a) => a.label),
    ["Details"],
  );
  actions![0].run();
  stop();
  assert.deepEqual(opened, [{ title: "Couldn't install it", text: all.trim() }]);
  assert.ok(!("actions" in failedToast(new Error("no space left on the disk\n"))), "one line: the toast says it");
});

test("a refused install says why, in Paperboat's words as it refused, and Details has all it said", () => {
  const step = "checking RigidBodyDynamics against your packages (julia)…\n",
    index =
      "paperboat: index lab: offline: using the cache from 2026-12-24T08:10:00Z (could not fetch https://example.invalid/lab.git: Could not resolve host: example.invalid)\n",
    conflict =
      "robotics-lab 1.0.0 was not installed: RigidBodyDynamics can't be installed: it conflicts with your packages, or can't be resolved; nothing was changed",
    why = "RigidBodyDynamics needs StaticArrays 2; you have 1.9 (from control)\n";
  for (const [what, all, line] of [
    ["a step before it", `${step}paperboat: ${conflict}:\n${why}`, conflict],
    ["a word about an index before it", `${index}${step}paperboat: ${conflict}:\n${why}`, conflict],
    [
      "one line after a word about an index",
      `${index}paperboat: no package robotic in lab\n`,
      "no package robotic in lab",
    ],
    ["the server's own lead-in", `paperboat package install: ${conflict}:\n${why}`, conflict],
    [
      "the server's before the command's",
      `paperboat package install: ${step}paperboat: ${conflict}:\n${why}`,
      conflict,
    ],
    ["a refusal as --json has it", `${conflict}:\n${why}`, conflict],
  ]) {
    const { detail, actions } = failedToast(new Error(all), "Couldn't install it");
    assert.equal(detail, line, what);
    const opened: Details[] = [];
    const stop = onDetails((d) => void opened.push(d));
    actions![0].run();
    stop();
    assert.equal(opened[0].text, all.trim(), what);
  }
  const running = failedToast("paperboat: an update of robotics-lab is running; try again when it is done\n", "x");
  assert.deepEqual(running, {
    title: "x",
    detail: "an update of robotics-lab is running; try again when it is done",
    state: "failed",
  });
});

test("a failure says what failed in the error's words; a copy says what was copied, cut at 80", () => {
  assert.deepEqual(failedToast(new Error("no such file")), {
    title: "Couldn't do that",
    detail: "no such file",
    state: "failed",
    msg: "kit.msg.failed",
  });
  assert.deepEqual(failedToast("offline", "Couldn't save"), {
    title: "Couldn't save",
    detail: "offline",
    state: "failed",
  });
  assert.deepEqual(failedToast({ message: "from a server" }), {
    title: "Couldn't do that",
    detail: "from a server",
    state: "failed",
    msg: "kit.msg.failed",
  });
  assert.deepEqual(copiedToast("notes/a.md", "Path"), {
    title: "Path copied",
    detail: "notes/a.md",
    state: "done",
    msg: "kit.msg.copied",
  });
  assert.equal(copiedToast("x".repeat(100), "Link").detail, `${"x".repeat(80)}…`);
});

test("useToasts' fail and copy show those toasts; a clipboard that refuses fails", async () => {
  let toasts!: ReturnType<typeof useToasts>;
  function Probe() {
    toasts = useToasts();
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Probe)));
  const written: string[] = [];
  let refuse = false;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: async (t: string) => {
          if (refuse) throw new Error("not allowed");
          written.push(t);
        },
      },
    },
  });
  await act(async () => {
    toasts.fail(new Error("boom"));
  });
  await act(async () => {
    await toasts.copy("~/lab/a.psf", "Path");
  });
  refuse = true;
  await act(async () => {
    await toasts.copy("x", "Link");
  });
  // outside a secure context there is no clipboard: a failed toast, never a throw
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
  await act(async () => {
    await toasts.copy("y", "Link");
  });
  assert.deepEqual(written, ["~/lab/a.psf"]);
  assert.deepEqual(
    toasts.toasts.map((t) => [t.title, t.detail, t.state]),
    [
      ["Couldn't do that", "boom", "failed"],
      ["Path copied", "~/lab/a.psf", "done"],
      ["Couldn't do that", "not allowed", "failed"],
      ["Couldn't do that", "Cannot read properties of undefined (reading 'writeText')", "failed"],
    ],
  );
  await act(async () => root.unmount());
});

test("under the app's DocsScope a kit toast links Learn more to its entry in the app's docs; without one, no link", async () => {
  const { DocsScope, Toasts, Notifications, kitToast } = kit;
  const at = "https://paperboatlab.org/docs/julix/next/help/";
  const toasts = [
    { id: 1, ...kitToast("kit.msg.renamed", { from: "a.jl", to: "b.jl" }) },
    { id: 2, ...failedToast(new Error("gone")) },
    { id: 3, ...failedToast(Object.assign(new Error("outside"), { help: `${at}julix.msg.outside-folder.html` })) },
    { id: 4, ...failedToast(new Error("x"), "Couldn't save") },
  ];
  const log = toasts.map((t) => ({ ...t, at: Date.now() }));
  const el = document.getElementById("r")!;
  const root = createRoot(el);
  const links = () =>
    [...el.querySelectorAll(".toasts .toast")].map((t) => t.querySelector(".toast-more")?.getAttribute("href") ?? null);
  await act(async () =>
    root.render(
      h(
        DocsScope,
        { docs: { app: "julix", version: "next" } },
        h(Toasts, { toasts, onDismiss: () => {} }),
        h(Notifications, { log, seenAt: 0, markSeen: () => {}, clearLog: () => {} }),
      ),
    ),
  );
  assert.deepEqual(links(), [
    `${at}kit.msg.renamed.html`,
    `${at}kit.msg.failed.html`,
    `${at}julix.msg.outside-folder.html`,
    null,
  ]);
  // the bell's entries too
  await act(async () => {
    (el.querySelector(".notes-anchor button") as HTMLButtonElement).click();
  });
  assert.deepEqual(
    [...el.querySelectorAll(".notifications li")].map(
      (li) => li.querySelector(".toast-more")?.getAttribute("href") ?? null,
    ),
    links(),
  );
  await act(async () => root.render(h(Toasts, { toasts, onDismiss: () => {} })));
  assert.deepEqual(links(), [null, null, `${at}julix.msg.outside-folder.html`, null]);
  await act(async () => root.unmount());
});

// paperboat-ui#482: ids were Date.now() + Math.random(), and two made together could get the same number, as the sum
// loses the last digits: the second toast then took the first one's place.
test("every toast gets its own id, also when the clock and the random number don't move", async (t) => {
  t.mock.method(Date, "now", () => 1_800_000_000_000);
  t.mock.method(Math, "random", () => 0.5);
  let toasts!: ReturnType<typeof useToasts>;
  function Probe() {
    toasts = useToasts();
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Probe)));
  const ids: number[] = [];
  await act(async () => {
    ids.push(toasts.show({ title: "One" }), toasts.show({ title: "Two" }));
  });
  // and a file step's toast, which makes its own id
  const files = new FileHistory({
    move: async () => {},
    trash: async (path) => ({ id: "t", path }),
    restore: async (_, path) => ({ path }),
  });
  for (const path of ["a", "b"]) ids.push(files.toast(files.record({ kind: "create", items: [{ path }] })).id);
  assert.equal(new Set(ids).size, 4, `ids ${ids.join(", ")}`);
  assert.deepEqual(
    toasts.toasts.map((x) => x.title),
    ["One", "Two"],
  );
  await act(async () => root.unmount());
});
