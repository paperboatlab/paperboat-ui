// A package's examples (paperboat#296, the P8 mockup): the offer to install one of a package you don't have, and the
// package on the ExampleBanner of one that is open. Driven in jsdom, with
// the offer of what else Ctrl K lists as not installed.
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
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/example-offer-test.mjs");
await build({
  stdin: {
    contents: `export { AppOffer, ExampleBanner, ExampleOffer, PackageOffer, usePaperboatRows } from "./src/index.ts";
      export { useInstallOffer } from "./src/offers/InstallOffer.tsx";`,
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
const { AppOffer, ExampleBanner, ExampleOffer, PackageOffer, useInstallOffer, usePaperboatRows } = await import(
  pathToFileURL(out).href
);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function render(el: unknown) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () => root.render(el as never));
  const click = (e: Element) =>
    act(async () => {
      e.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
  return { host, root, click };
}

test("the offer: what the package adds, Cancel first, which installs nothing, then Install and open", async () => {
  const said: string[] = [];
  const adds = [
    { what: "Simplicial toolkit", name: "optimization" },
    { what: "Julia package", name: "JulixOptim" },
    { what: "Examples", name: "4" },
  ];
  const offer = {
    name: "LQR cart",
    pkg: "optimization",
    adapter: { install: async () => void said.push("install"), open: async () => void said.push("open") },
    onClose: () => said.push("close"),
  };
  const { host, root, click } = await render(
    h(ExampleOffer, { ...offer, version: "0.2.0", index: "paperboatlab", adds }),
  );
  assert.equal(host.querySelector(".dialog h2")?.textContent, "Open LQR cart?");
  assert.match(
    host.querySelector(".dialog p")!.textContent!,
    /LQR cart is an example in the package optimization 0\.2\.0, which you don't have\. Install it, then open the example\?/,
  );
  assert.deepEqual(
    [...host.querySelectorAll(".offer-adds li")].map((li) => li.textContent),
    ["Simplicial toolkitoptimization", "Julia packageJulixOptim", "Examples4"],
  );
  assert.equal(host.querySelector(".dialog-foot")?.textContent, "From paperboatlab's index");
  const keys = () => [...host.querySelectorAll<HTMLButtonElement>(".dialog-actions button")];
  assert.deepEqual(
    keys().map((k) => k.firstChild?.textContent),
    ["Cancel", "Install and open"],
  );
  assert.match(keys()[1].className, /\bprimary\b/);
  // while the dry run is read: a spinner, and no line where no index is named
  await act(async () => root.render(h(ExampleOffer, offer)));
  assert.match(host.querySelector(".offer-wait")!.textContent!, /Reading what it adds/);
  assert.equal(host.querySelector(".dialog-foot"), null);
  await click(keys()[0]);
  assert.deepEqual(said, ["close"]);
  await act(async () => root.unmount());
});

test("the adapter flow installs before opening, keeps failures in the offer, retries the failed step, and can cancel", async () => {
  const calls: string[] = [];
  let installCount = 0;
  let openCount = 0;
  let closed = 0;
  const { host, root, click } = await render(
    h(ExampleOffer, {
      name: "Beam",
      pkg: "optimization",
      adapter: {
        install: async () => {
          calls.push("install");
          if (++installCount === 1) throw Error("offline");
        },
        open: async () => {
          calls.push("open");
          if (++openCount === 1) throw Error("not ready");
        },
      },
      onClose: () => closed++,
    }),
  );
  await click([...host.querySelectorAll(".dialog-actions button")][1]);
  await settle();
  assert.match(host.querySelector('[role="alert"]')?.textContent ?? "", /Install failed: offline/);
  assert.deepEqual(calls, ["install"]);
  await click([...host.querySelectorAll(".dialog-actions button")][1]);
  await settle();
  assert.match(
    host.querySelector('[role="alert"]')?.textContent ?? "",
    /Installed, but the example could not open: not ready/,
  );
  assert.deepEqual(calls, ["install", "install", "open"]);
  assert.equal(host.querySelector(".dialog-actions .primary")?.textContent, "Open example");
  await click([...host.querySelectorAll(".dialog-actions button")][1]);
  await settle();
  assert.deepEqual(calls, ["install", "install", "open", "open"], "an open retry does not install twice");
  assert.equal(closed, 1);
  await act(async () => root.unmount());

  const cancelled: string[] = [];
  const c = await render(
    h(ExampleOffer, {
      name: "Beam",
      pkg: "optimization",
      adapter: {
        install: async () => cancelled.push("install"),
        open: async () => cancelled.push("open"),
      },
      onClose: () => cancelled.push("close"),
    }),
  );
  await c.click([...c.host.querySelectorAll(".dialog-actions button")][0]);
  assert.deepEqual(cancelled, ["close"], "Cancel never starts install or open");
  await act(async () => c.root.unmount());
});

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
type Ask = (o: unknown) => void;
/** A window with the offer of what Ctrl K lists as not installed, and what it did. */
async function installs(plan: () => Promise<unknown>, install: (line: (s: string) => void) => Promise<void>) {
  const did: string[] = [];
  let ask: Ask = () => {};
  function Window() {
    const o = useInstallOffer({
      plan,
      install: (pkg: string, version: string, line: (s: string) => void) => {
        did.push(`install ${pkg} ${version}`.trim());
        return install(line);
      },
      show: (news: { title: string }) => did.push(news.title),
    });
    ask = o.ask as Ask;
    return o.element as never;
  }
  const { host, root, click } = await render(h(Window));
  const keys = () => [...host.querySelectorAll<HTMLButtonElement>(".dialog-actions button")];
  const text = (at: string) => host.querySelector(at)?.textContent;
  return { did, ask: (o: unknown) => act(async () => ask(o)), host, root, click, keys, text };
}
const KALMAN = { id: "block:control/kalman", kind: "block", label: "kalman", installed: false, package: "control" };
const PLAN = {
  package: { version: "0.3.1" },
  addons: [{ kind: "toolkit", name: "control", state: "install", handler: { label: "Simplicial toolkit" } }],
};

test("a block of a package you don't have: the window says what comes, installs, then adds it", async () => {
  let failing = true;
  let done: () => void = () => {};
  const w = await installs(
    async () => PLAN,
    (line) => (line("Fetching control 0.3.1"), new Promise((resolve) => (done = resolve))),
  );
  const use = {
    is: "a block",
    verb: "add",
    doing: "Adding…",
    does: "adds the block",
    also: "The station starts again before that.",
    run: async () => {
      w.did.push("add");
      if (failing) throw Error("the station is down");
    },
  };
  await w.ask({ row: KALMAN, package: "control", use });
  assert.equal(w.text(".dialog h2"), "Add kalman?");
  assert.equal(
    w.text(".dialog p"),
    "kalman is a block in the package control 0.3.1, which you don't have. Install it, then add the block? The station starts again before that.",
  );
  assert.equal(w.text(".offer-adds"), "Simplicial toolkitcontrol");
  assert.equal(w.keys()[1].textContent, "Install and add");
  await w.click(w.keys()[1]);
  assert.match(w.keys()[1].textContent!, /Installing…/);
  assert.equal(w.text(".dialog-foot"), "Fetching control 0.3.1", "the install's latest line");
  await w.click(w.keys()[0]);
  assert.ok(w.host.querySelector(".dialog"), "not closed while it installs");
  await act(async () => done());
  await settle();
  assert.equal(w.text('[role="alert"]'), "Installed, but the next step failed: the station is down");
  assert.equal(w.keys()[1].textContent, "Add");
  failing = false;
  await w.click(w.keys()[1]);
  await settle();
  assert.equal(w.host.querySelector(".dialog"), null);
  assert.deepEqual(w.did, ["install control 0.3.1", "control 0.3.1 installed", "add", "add"], "installed once");
  await act(async () => w.root.unmount());
});

test("one that can't be installed yet: the window says what is missing before it is tried, and can be tried", async () => {
  const w = await installs(
    async () => PLAN,
    async () => {},
  );
  await w.ask({ row: { ...KALMAN, why: "CMake isn't here: sudo dnf install cmake" }, package: "control" });
  assert.equal(w.text('[role="alert"]'), "Can't be installed yet: CMake isn't here: sudo dnf install cmake");
  assert.deepEqual(w.did, []);
  await w.click(w.keys()[1]); // installed meanwhile
  await settle();
  assert.deepEqual(w.did, ["install control 0.3.1", "control 0.3.1 installed"]);
  await w.ask({ row: KALMAN, package: "control" });
  assert.equal(w.text('[role="alert"]'), undefined, "not said of the next one");
  await act(async () => w.root.unmount());
});

test("a package, and a thing this app can't use: only installed; no answer about what it adds is no fault", async () => {
  const w = await installs(
    async () => Promise.reject(Error("no answer")),
    async () => {},
  );
  await w.ask({ row: KALMAN, package: "control" });
  assert.equal(w.text(".dialog h2"), "Install control?");
  assert.equal(w.text(".dialog p"), "kalman is in the package control, which you don't have. Install the package?");
  await w.ask({ row: { ...KALMAN, id: "package:control", kind: "package", label: "control" }, package: "control" });
  assert.equal(w.text(".dialog p"), "You don't have the package control. Install it?");
  assert.equal(w.keys()[1].textContent, "Install");
  await w.click(w.keys()[1]);
  await settle();
  assert.equal(w.host.querySelector(".dialog"), null);
  assert.deepEqual(w.did, ["install control", "control installed"]);
  await act(async () => w.root.unmount());
});

test("a package that has a label is called by it, installed by its name", async () => {
  const w = await installs(
    async () => ({ ...PLAN, package: { version: "0.3.1", label: "Control toolbox" } }),
    async () => {},
  );
  await w.ask({ row: KALMAN, package: "control" });
  await settle();
  assert.equal(w.text(".dialog h2"), "Install Control toolbox?");
  assert.equal(
    w.text(".dialog p"),
    "kalman is in the package Control toolbox 0.3.1, which you don't have. Install the package?",
  );
  assert.equal(w.host.querySelector(".offer-adds")!.getAttribute("aria-label"), "What Control toolbox adds");
  await w.click(w.keys()[1]);
  await settle();
  assert.deepEqual(w.did, ["install control 0.3.1", "Control toolbox 0.3.1 installed"]);
  await act(async () => w.root.unmount());

  // a package's own row has its label before anything says what it adds, and without
  const unread = await installs(
    async () => Promise.reject(Error("no answer")),
    async () => {},
  );
  const own = { ...KALMAN, id: "package:control", kind: "package", label: "Control toolbox" };
  await unread.ask({ row: own, package: "control" });
  assert.equal(unread.text(".dialog h2"), "Install Control toolbox?");
  assert.equal(unread.text(".dialog p"), "You don't have the package Control toolbox. Install it?");
  await act(async () => unread.root.unmount());

  const offer = { name: "LQR cart", pkg: "control", adds: [], adapter: {}, onClose: () => {} };
  const example = await render(h(ExampleOffer, { ...offer, label: "Control toolbox", version: "0.3.1" }));
  assert.match(
    example.host.querySelector(".dialog p")!.textContent!,
    /LQR cart is an example in the package Control toolbox 0\.3\.1, which you don't have\./,
  );
  await act(async () => example.root.unmount());
});

test("the search's rows from the list: one that is not installed installs its package, and the list is read again", async () => {
  let read = 0,
    installed = false,
    found: { id: string; run: () => void }[] = [];
  function Window({ searching }: { searching: boolean }) {
    const rows = usePaperboatRows({
      app: "simplicial",
      read: async () => (read++, [{ ...KALMAN, installed }]),
      listen: () => () => {},
      searching,
      plan: async () => PLAN,
      install: async () => void (installed = true),
      show: () => {},
      openApp: () => {},
      showApps: () => {},
      openExample: () => {},
      offerExample: () => {},
    });
    found = rows.items;
    return rows.offer as never;
  }
  const { host, root, click } = await render(h(Window, { searching: false }));
  await settle();
  assert.deepEqual([found.length, read], [0, 1], "no rows while the search is closed");
  await act(async () => root.render(h(Window, { searching: true })));
  assert.deepEqual(
    found.map((r) => r.id),
    ["block:control/kalman"],
  );
  await act(async () => found[0].run());
  await click(host.querySelector(".dialog-actions .primary")!);
  await settle();
  assert.deepEqual([host.querySelector(".dialog"), found.length, read], [null, 0, 2]);
  await act(async () => root.unmount());
});

test("the banner: a package's example has its package after the name; one without has none", async () => {
  let { host, root } = await render(
    h(ExampleBanner, { name: "Beam sizing", pkg: "optimization 0.2.0", folder: "~/work", onCopy: () => {} }),
  );
  assert.equal(host.querySelector(".example-banner b")?.textContent, "Beam sizing");
  assert.equal(host.querySelector(".example-banner-pkg")?.textContent, "optimization 0.2.0");
  await act(async () => root.unmount());
  ({ host, root } = await render(h(ExampleBanner, { name: "01 Numerics", onCopy: () => {} })));
  assert.equal(host.querySelector(".example-banner-pkg"), null);
  await act(async () => root.unmount());
});

test("a package offer, boxed (Articula's MSL offer): rows removed and added in mono, its keys, Esc the safe one", async () => {
  const said: string[] = [];
  const { host, root, click } = await render(
    h(PackageOffer, {
      boxed: true,
      title: "Use the index's Modelica Standard Library?",
      question: "Put it in place of yours?",
      rows: [
        ["Yours, removed", "Modelica 4.1.0+maint.om"],
        ["Package", "msl 4.1.0"],
      ],
      rowsLabel: "What it removes and adds",
      foot: "From paperboatlab's index",
      ok: "Replace",
      no: "Keep mine",
      onOk: () => said.push("ok"),
      onNo: () => said.push("no"),
    }),
  );
  assert.match(host.querySelector(".dialog")!.className, /\bpackage-offer\b.*\bboxed\b/);
  const list = host.querySelector(".offer-adds.boxed")!;
  assert.equal(list.getAttribute("aria-label"), "What it removes and adds");
  assert.deepEqual(
    [...list.querySelectorAll("li")].map((li) => [
      li.querySelector("span")!.textContent,
      li.querySelector("code")!.textContent,
    ]),
    [
      ["Yours, removed", "Modelica 4.1.0+maint.om"],
      ["Package", "msl 4.1.0"],
    ],
  );
  const keys = [...host.querySelectorAll<HTMLButtonElement>(".dialog-actions button")];
  assert.deepEqual(
    keys.map((k) => k.firstChild?.textContent),
    ["Keep mine", "Replace"],
  );
  await click(keys[1]);
  await click(keys[0]);
  assert.deepEqual(said, ["ok", "no"]);
  await act(async () => root.unmount());
});

test("an example's app (AppOffer): one key, then the leaves of an update; a guest has only Close", async () => {
  const needs = { app: "rig", label: "Rig", needed: "0.2.0", have: "0.1.0", action: "update", example: "Motor rig" };
  const pressed: string[] = [];
  const on = { onOk: () => pressed.push("ok"), onClose: () => pressed.push("close") };
  const owner = await render(h(AppOffer, { needs, leaves: "duck would wait", ...on }));
  assert.equal(owner.host.querySelector(".dialog h2")?.textContent, "Update Rig?");
  assert.match(owner.host.querySelector(".dialog")!.textContent!, /you have 0\.1\.0\..*duck would wait/s);
  await owner.click(owner.host.querySelector(".key.primary")!);
  assert.deepEqual(pressed, ["ok"]);
  await act(async () => owner.root.unmount());

  const guest = await render(h(AppOffer, { needs, leaves: "duck would wait", guest: true, ...on }));
  const text = guest.host.querySelector(".dialog")!.textContent!;
  assert.match(text, /The host has to update it\./);
  assert.doesNotMatch(text, /duck would wait/);
  assert.equal(guest.host.querySelectorAll(".dialog-actions .key, .dialog .key").length, 1);
  await act(async () => guest.root.unmount());
});
