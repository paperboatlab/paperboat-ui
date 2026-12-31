// What every app does around the offer of an example whose package isn't installed (paperboat-ui#369): the offer,
// what the package adds, the install with its toasts, opening it afterwards, and the banner's Copy. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const out = path.join(import.meta.dirname, "../node_modules/.cache/use-example-offer-test.mjs");
await build({
  stdin: {
    contents: 'export { copyExampleTo, exampleNotCopied, useExampleOffer } from "./src/offers/useExampleOffer.ts";',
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
const { copyExampleTo, exampleNotCopied, useExampleOffer } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const needs = (pkg: string, version = "") => ({ install: { package: pkg, version, command: `add ${pkg}` } });
const EXAMPLES = [{ id: "Rigs/Pendulum", name: "Pendulum", version: "1.2.0", index: "paperboatlab" }];

/** The hook in a component: `now()` is what it gives after the last draw. */
async function hook(app: Record<string, unknown> = {}) {
  const toasts: Record<string, unknown>[] = [];
  const failures: unknown[] = [];
  let given: any;
  const props = {
    examples: EXAMPLES,
    open: async () => {},
    plan: async () => ({ addons: [{ kind: "block", name: "Motor" }] }),
    install: async () => {},
    show: (t: Record<string, unknown>) => {
      toasts.push(t);
      return (t.id as number) ?? 7;
    },
    said: {
      installing: (o: { pkg: string }, line?: string) => ({ title: `Installing ${o.pkg}`, detail: line }),
      installed: (o: { pkg: string }) => ({ title: `Installed ${o.pkg}` }),
      notInstalled: (o: { pkg: string }, e: Error) => ({ title: `${o.pkg} not installed`, detail: e.message }),
    },
    failed: (e: unknown) => failures.push(e),
    ...app,
  };
  const Probe = () => {
    given = useExampleOffer(props);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(h(Probe)));
  return {
    now: () => given,
    toasts,
    failures,
    run: (f: () => unknown) => act(async () => void (await f())),
    close: () => act(async () => root.unmount()),
  };
}

test("an example that opens offers nothing", async () => {
  const t = await hook();
  await t.run(() => t.now().openExample("Rigs/Pendulum"));
  assert.equal(t.now().offer, null);
  assert.deepEqual(t.failures, []);
  await t.close();
});

test("one that needs a package is offered, with what the package adds, whether refused or answered so", async () => {
  for (const open of [
    async () => {
      throw Object.assign(new Error("not installed"), needs("Rigs"));
    },
    async () => needs("Rigs"),
  ]) {
    const t = await hook({ open });
    await t.run(() => t.now().openExample("Rigs/Pendulum"));
    const { adapter, onClose, ...offer } = t.now().offer.props;
    assert.deepEqual(offer, {
      name: "Pendulum",
      pkg: "Rigs",
      label: undefined,
      version: "1.2.0",
      index: "paperboatlab",
      adds: [{ what: "block", name: "Motor" }],
    });
    assert.deepEqual(t.failures, []);
    await t.run(onClose);
    assert.equal(t.now().offer, null);
    await t.close();
  }
});

test("the offer and the app's words get the package's label, once the dry run says it", async () => {
  const t = await hook({
    open: async () => needs("Rigs"),
    plan: async () => ({ package: { label: "Test rigs" }, addons: [] }),
    said: {
      installing: (o: { pkg: string; label?: string }) => ({ title: `Installing ${o.label}` }),
      installed: (o: { label?: string }) => ({ title: `Installed ${o.label}` }),
      notInstalled: () => ({ title: "" }),
    },
  });
  await t.run(() => t.now().openExample("Rigs/Pendulum"));
  assert.deepEqual([t.now().offer.props.pkg, t.now().offer.props.label], ["Rigs", "Test rigs"]);
  await t.run(() => t.now().offer.props.adapter.install());
  assert.deepEqual(
    t.toasts.map((toast) => toast.title),
    ["Installing Test rigs", "Installed Test rigs"],
  );
  await t.close();
});

test("any other refusal is the app's to say", async () => {
  const t = await hook({
    open: async () => {
      throw new Error("no such example");
    },
  });
  await t.run(() => t.now().openExample("Rigs/Pendulum"));
  assert.equal(t.now().offer, null);
  assert.equal((t.failures[0] as Error).message, "no such example");
  await t.close();
});

test("the install says each line in one toast, then that it is installed", async () => {
  const t = await hook({
    open: async () => needs("Rigs"),
    install: async (_: unknown, line: (text: string) => void) => line("Downloading"),
  });
  await t.run(() => t.now().openExample("Rigs/Pendulum"));
  await t.run(() => t.now().offer.props.adapter.install());
  assert.deepEqual(t.toasts, [
    { title: "Installing Rigs", detail: undefined, state: "working" },
    { title: "Installing Rigs", detail: "Downloading", id: 7, state: "working" },
    { title: "Installed Rigs", id: 7 },
  ]);
  await t.close();
});

test("an install that fails says so in the same toast and in the offer", async () => {
  const t = await hook({
    open: async () => needs("Rigs"),
    install: async () => {
      throw new Error("offline");
    },
  });
  await t.run(() => t.now().openExample("Rigs/Pendulum"));
  await assert.rejects(t.now().offer.props.adapter.install(), /offline/);
  assert.deepEqual(t.toasts.at(-1), { state: "failed", title: "Rigs not installed", detail: "offline", id: 7 });
  await t.close();
});

test("after the install, one that needs another package offers that one", async () => {
  let answer = needs("Rigs");
  const t = await hook({ open: async () => answer });
  await t.run(() => t.now().openExample("Rigs/Pendulum"));
  const first = t.now().offer;
  answer = needs("Motors", "2.0.0");
  await t.run(() => assert.rejects(first.props.adapter.open(), /Pendulum still needs Motors to open/));
  assert.equal(t.now().offer.props.pkg, "Motors");
  assert.equal(t.now().offer.props.version, "2.0.0");
  assert.notEqual(t.now().offer.key, first.key, "a new dialog, at its first step");
  assert.deepEqual(t.failures, []);
  await t.close();
});

test("an example as Ctrl K lists it is offered as it is, one with no version or index too", async () => {
  const t = await hook();
  await t.run(() =>
    t.now().offerExample({ id: "Rigs/Cart", name: "Cart", package: "Rigs", version: "0.3.0", index: "paperboatlab" }),
  );
  const listed = t.now().offer;
  assert.deepEqual(
    [listed.props.name, listed.props.pkg, listed.props.version, listed.props.index],
    ["Cart", "Rigs", "0.3.0", "paperboatlab"],
  );
  await t.run(() => t.now().offerExample({ id: "Rigs/Cart", name: "Cart", package: "Rigs", version: null }));
  assert.deepEqual([t.now().offer.props.version, t.now().offer.props.index], [undefined, undefined]);
  assert.notEqual(t.now().offer.key, listed.key, "a new dialog, at its first step");
  await t.close();
});

test("the banner's Copy goes where the example came from, else to a folder picked or asked for, and says how", async () => {
  const said: string[] = [];
  let refused = "";
  const to = {
    name: "Furuta Lab",
    copy: async (p: string) => {
      said.push(`copy ${p}`);
      if (refused) throw new Error(refused);
      return `${p}/furuta`;
    },
    ask: () => said.push("ask"),
    show: (t: { title: string; detail?: unknown; state?: string }) => said.push(`${t.state}: ${t.title}, ${t.detail}`),
  };
  const settled = () => new Promise((r) => setTimeout(r, 0));
  copyExampleTo({ ...to, from: "~/rig" });
  await settled();
  copyExampleTo(to);
  const shell = { pickFolder: async (title: string) => (said.push(title), "~/copy") };
  Object.assign(dom.window, { paperboatShell: shell });
  copyExampleTo(to);
  await settled();
  refused = "~/copy/furuta is in the way";
  copyExampleTo({ ...to, from: "~/copy" });
  await settled();
  assert.deepEqual(said, [
    "copy ~/rig",
    "done: Copied Furuta Lab, to ~/rig/furuta, opening in a new window",
    "ask",
    "Copy the example to",
    "copy ~/copy",
    "done: Copied Furuta Lab, to ~/copy/furuta, opening in a new window",
    "copy ~/copy",
    "failed: Couldn't copy Furuta Lab, ~/copy/furuta is in the way",
  ]);
});

test("a refused copy says its first line, keeps the rest behind Details and the server's own Learn more", () => {
  const refused = Object.assign(new Error("paperboat: the folder is not empty:\n  furuta/notes.md"), {
    help: "https://docs.example/msg",
    msg: "julix.msg.hub-folder-taken",
  });
  const t = exampleNotCopied("Furuta Lab", refused);
  assert.equal(t.detail, "the folder is not empty");
  assert.deepEqual(
    t.actions?.map((a: { label: string }) => a.label),
    ["Details"],
  );
  assert.deepEqual([t.help, t.msg], [refused.help, refused.msg]);
  assert.equal(exampleNotCopied("Furuta Lab", "no room").msg, "kit.msg.example-not-copied");
});

const newer = {
  app: "simplicial",
  label: "Simplicial",
  needed: "0.19.0",
  have: "0.18.0",
  action: "update",
  example: "Pendulum",
};

test("one that needs a newer app is offered in place of an error, and its key opens the Launcher on it", async () => {
  for (const open of [
    async () => {
      throw Object.assign(new Error("needs Simplicial 0.19.0"), { needs_app: newer });
    },
    async () => ({ needs_app: newer }),
  ]) {
    const opened: unknown[] = [];
    const t = await hook({ open, app: { open: (n: unknown) => opened.push(n) } });
    await t.run(() => t.now().openExample("Rigs/Pendulum"));
    const { onOk, onClose, ...offer } = t.now().offer.props;
    assert.deepEqual(offer, { needs: newer, inApp: true, guest: undefined, paperboatKey: "Update Paperboat" });
    assert.deepEqual(t.failures, []);
    await t.run(() => onOk());
    assert.deepEqual(opened, [newer]);
    assert.equal(t.now().offer, null);
    await t.close();
  }
});

test("a guest's is offered as such; without `app` it is a failure as before", async () => {
  const refused = Object.assign(new Error("needs Simplicial 0.19.0"), { needs_app: newer });
  const open = async () => {
    throw refused;
  };
  const guest = await hook({ open, app: { guest: true, open: () => {} } });
  await guest.run(() => guest.now().openExample("Rigs/Pendulum"));
  assert.equal(guest.now().offer.props.guest, true);
  await guest.run(() => guest.now().offer.props.onClose());
  assert.equal(guest.now().offer, null);
  await guest.close();
  const bare = await hook({ open });
  await bare.run(() => bare.now().openExample("Rigs/Pendulum"));
  assert.equal(bare.now().offer, null);
  assert.deepEqual(bare.failures, [refused]);
  await bare.close();
});

test("where this app can be closed and opened again, the key updates it and opens the example", async () => {
  const open = async () => ({ needs_app: newer });
  const ran: unknown[] = [];
  const reopen = {
    app: "simplicial",
    plan: async () => ({ ends: [{ words: "2 people are in Lab; what runs there ends" }] }),
    run: async (n: unknown, example: string) => void ran.push([n, example]),
    working: () => true,
  };
  const t = await hook({ open, app: { open: () => assert.fail("not the Launcher"), reopen } });
  await t.run(() => t.now().openExample("Rigs/Pendulum"));
  assert.deepEqual(t.now().offer.props.reopen, {
    self: true,
    ends: ["2 people are in Lab; what runs there ends."],
    working: true,
  });
  await t.run(() => t.now().offer.props.onOk());
  assert.deepEqual(ran, [[newer, "Rigs/Pendulum"]]);
  assert.equal(t.now().offer, null);
  await t.close();

  // a Paperboat too old for it: its dry run fails, and the key opens the Launcher as before
  const opened: unknown[] = [];
  const old = await hook({
    open,
    app: {
      open: (n: unknown) => opened.push(n),
      reopen: { ...reopen, plan: async () => Promise.reject(new Error("unknown flag --reopen")) },
    },
  });
  await old.run(() => old.now().openExample("Rigs/Pendulum"));
  assert.equal(old.now().offer.props.reopen, undefined);
  await old.run(() => old.now().offer.props.onOk());
  assert.deepEqual(opened, [newer]);
  await old.close();
});
