// The two toasts every app writes the same (paperboat-ui#174): "Couldn't do that" with the error's words, and
// "… copied" after the clipboard took a text. Pure builders, and useToasts' fail and copy driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { copiedToast, failedToast } from "../src/feedback/toastModel.ts";
import type { useToasts as UseToasts } from "../src/feedback/Toasts.tsx";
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
      'export { useToasts, Toasts, Notifications } from "./src/feedback/Toasts.tsx"; export { DocsScope } from "./src/help/HelpScope.tsx"; export { kitToast } from "./src/feedback/catalogue.ts"; export { tellWindow } from "./src/feedback/kitNews.ts";',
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
const { useToasts }: { useToasts: typeof UseToasts } = kit;
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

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

// news the kit has with no app code between (a setting that couldn't be saved, paperboat-ui#457)
test("the window's useToasts shows the kit's own news, also what was told before it was there", async () => {
  const { tellWindow } = kit;
  tellWindow({ id: -901, title: "Told early", state: "failed" });
  let toasts!: ReturnType<typeof useToasts>;
  function Probe() {
    toasts = useToasts();
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Probe)));
  await act(async () => tellWindow({ id: -902, title: "Told later" }));
  await act(async () => tellWindow({ id: -902, title: "Told again" }));
  assert.deepEqual(
    toasts.toasts.map((t) => t.title),
    ["Told early", "Told again"],
  );
  assert.equal(toasts.log.length, 2, "both in the bell");
  await act(async () => root.unmount());
});
