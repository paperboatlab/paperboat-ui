// useSettings (paperboat-ui#131) driven in jsdom with a fake IO whose writes answer when told: the races a page sees.
// (The harness is the #131 review's.)
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
const dom = new JSDOM("<!doctype html><div id=r></div>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadSettings, useSettings } = await import("../src/workspace/settings.ts");
const { onKitNews } = await import("../src/feedback/kitNews.ts");
/** What the window's toasts would be told while `run` runs. */
async function said(run: () => Promise<void>) {
  const news: { id: number; title: string; detail?: string; state?: string }[] = [];
  onKitNews(() => {})(); // what the tests before left waiting is theirs
  const stop = onKitNews((n) => news.push(n));
  await run();
  stop();
  return news;
}

type Raw = Record<string, unknown>;
// a server: the file, writes held until answered, pushes on demand
function server(file: Raw) {
  const watchers = new Set<(r: unknown) => void>();
  const writes: { patch: Raw; ok: (r: unknown) => void; no: (e: Error) => void }[] = [];
  return {
    file,
    io: {
      get: async () => ({ ...file }),
      put: (patch: Raw) => new Promise<unknown>((ok, no) => writes.push({ patch, ok, no })),
      watch: (on: (r: unknown) => void) => {
        watchers.add(on);
        return () => watchers.delete(on);
      },
    },
    writes,
    // the CLI applies write i (in the order given): rev+1, then pushes the file and answers
    apply(i: number, { push = true, answer = true } = {}) {
      const w = writes[i];
      Object.assign(file, w.patch, { rev: (file.rev as number) + 1 });
      const copy = { ...file };
      if (push) for (const on of watchers) on(copy);
      if (answer) w.ok(copy);
      return copy;
    },
    fail(i: number) {
      writes[i].no(new Error("no CLI"));
    },
    push(raw: Raw) {
      for (const on of watchers) on(raw);
    },
  };
}

async function mount(srv: ReturnType<typeof server>) {
  const loaded = await loadSettings(srv.io as never);
  const seen: unknown[] = [];
  let set!: (k: string, v: never) => void;
  function Probe() {
    const [s, put] = useSettings(srv.io as never, loaded);
    set = put as never;
    seen.push(s.scale);
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Probe)));
  const now = () => seen.at(-1);
  return {
    set: async (k: string, v: unknown) => act(async () => set(k, v as never)),
    now,
    seen,
    root,
    step: async (f: () => void) =>
      act(async () => {
        f();
        await new Promise((r) => setTimeout(r, 0));
      }),
  };
}

test("one key, A then B then A: one write in flight, then the newest pick; the screen never shows B after the last pick", async () => {
  const srv = server({ version: 1, rev: 1, scale: 1 });
  const p = await mount(srv);
  await p.set("scale", 1.25);
  await p.set("scale", 0.75);
  await p.set("scale", 1.25);
  assert.equal(srv.writes.length, 1, "one write in flight for the key");
  const before = p.seen.length;
  await p.step(() => srv.apply(0)); // the first write (1.25) lands and answers: the newest pick goes next
  assert.deepEqual(
    srv.writes.map((w) => w.patch.scale),
    [1.25, 1.25],
  );
  await p.step(() => srv.apply(1));
  const shown = p.seen.slice(before);
  assert.equal(p.now(), 1.25);
  assert.ok(!shown.includes(0.75), "never back to 0.75 while the last pick (1.25) waits");
  p.root.unmount();
});

test("a write that fails: back to the file's value", async () => {
  const srv = server({ version: 1, rev: 1, scale: 1 });
  const p = await mount(srv);
  await p.set("scale", 1.25);
  await p.step(() => srv.fail(0));
  assert.equal(p.now(), 1, "back to the file's value: nothing was written");
  p.root.unmount();
});

test("another app changes the same key while ours is pending, and writes after us", async () => {
  const srv = server({ version: 1, rev: 1, scale: 1 });
  const p = await mount(srv);
  await p.set("scale", 1.25);
  const ours = srv.apply(0, { answer: false }); // ours lands first (rev 2), answer still on its way
  await p.step(() => {
    Object.assign(srv.file, { scale: 0.75, rev: 3 });
    srv.push({ ...srv.file });
  }); // the other app's, after
  await p.step(() => srv.writes[0].ok(ours)); // our answer (rev 2) arrives late
  assert.equal(p.now(), 0.75, "the file's newer value, not our late answer");
  p.root.unmount();
});

test("different keys never wait on each other; each keeps its pick while another's push comes", async () => {
  const srv = server({ version: 1, rev: 1, scale: 1, theme: "light" });
  const p = await mount(srv);
  await p.set("theme", "dark");
  await p.set("scale", 1.25);
  assert.equal(srv.writes.length, 2, "both out at once");
  await p.step(() => srv.apply(0)); // theme's lands, its push has the old scale
  assert.equal(p.now(), 1.25, "scale keeps its pick while its write waits");
  await p.step(() => srv.apply(1));
  assert.equal(p.now(), 1.25);
  p.root.unmount();
});

test("a write that never answers fails after its timeout: back to the file's value, the key free again", async () => {
  const srv = server({ version: 1, rev: 1, scale: 1 });
  (srv.io as { timeoutMs?: number }).timeoutMs = 50;
  const p = await mount(srv);
  await p.set("scale", 1.25);
  await p.step(() => {});
  await act(async () => {
    await new Promise((r) => setTimeout(r, 80));
  });
  assert.equal(p.now(), 1, "never written: the file's value");
  await p.set("scale", 0.75);
  assert.equal(srv.writes.length, 2, "the key's next pick goes out");
  await p.step(() => srv.apply(1)); // answered, else its timeout is said while a later test listens
  p.root.unmount();
});

test("the page going: picks not yet in the file are flushed in a way that outlives it", async () => {
  const srv = server({ version: 1, rev: 1, scale: 1, theme: "light" });
  const flushed: Raw[] = [];
  (srv.io as { flush?: (p: Raw) => void }).flush = (patch) => flushed.push(patch);
  const p = await mount(srv);
  await p.set("scale", 1.25);
  await p.set("scale", 0.75);
  await p.set("theme", "dark");
  await act(async () => {
    window.dispatchEvent(new window.Event("pagehide"));
  });
  assert.deepEqual(flushed, [{ scale: 0.75, theme: "dark" }], "the newest pick of each key not yet written");
  for (const i of [0, 1, 2]) await p.step(() => srv.apply(i)); // answered: none waits out its 15 s after the tests
  p.root.unmount();
});

// paperboat-ui#457: the choice went back without a word
test("a write that fails is said with the server's reason, one toast for however many keys", async () => {
  const srv = server({ version: 1, rev: 1, scale: 1, theme: "light" });
  const p = await mount(srv);
  const news = await said(async () => {
    await p.set("scale", 1.25);
    await p.set("theme", "dark");
    await p.step(() => srv.writes[0].no(new Error("can't write /h/settings.json: No space left on device")));
    await p.step(() =>
      srv.writes[1].no(new Error("Error invoking remote method 'settings:set': Error: can't lock /h/settings.json")),
    );
    await p.set("scale", 0.75);
    await p.step(() => srv.writes[2].no(new TypeError("Failed to fetch")));
  });
  assert.deepEqual(
    news.map((n) => [n.title, n.detail, n.state]),
    [
      ["Couldn't save the setting", "can't write /h/settings.json: No space left on device", "failed"],
      ["Couldn't save the setting", "can't lock /h/settings.json", "failed"],
      ["Couldn't save the setting", "the app's server doesn't answer", "failed"],
    ],
  );
  assert.equal(new Set(news.map((n) => n.id)).size, 1, "one toast, updated");
  p.root.unmount();
});

// paperboat-ui#454: `paperboat settings set` moves a damaged file aside instead of writing it
const aside = (n: number) =>
  new Error(
    `/h/settings.json isn't JSON: kept as /h/settings.json.bad-${n}, nothing written; change the setting again to start a new file`,
  );
const kept = (n: number) => [
  "Your settings file was damaged",
  `kept as /h/settings.json.bad-${n} · a new one starts from the defaults`,
  "warning",
];

test("a damaged settings.json put aside is said, with where it is: at the start and at a change", async () => {
  const srv = server({ version: 1, rev: 1, scale: 1 });
  const atStart = await said(async () => {
    // the one-time move of an app's old place is its first write; the CLI refuses it
    await loadSettings({
      get: async () => ({}),
      put: async () => Promise.reject(aside(1)),
      legacy: async () => ({}),
      legacyName: "julix.toml",
    } as never);
    // another refusal there stays quiet: nothing was changed by hand, and it is tried again next start
    await loadSettings({
      get: async () => ({}),
      put: async () => Promise.reject(new Error("can't write /h/settings.json: Read-only file system")),
      legacy: async () => ({}),
      legacyName: "julix.toml",
    } as never);
  });
  assert.deepEqual(
    atStart.map((n) => [n.title, n.detail, n.state]),
    [kept(1)],
  );
  const p = await mount(srv);
  const open = await said(async () => {
    await p.set("scale", 1.25);
    await p.step(() => srv.writes[0].no(aside(2)));
  });
  assert.deepEqual(
    open.map((n) => [n.title, n.detail, n.state]),
    [kept(2)],
  );
  assert.notEqual(open[0].id, atStart[0].id, "each kept file has its own entry in the bell");
  p.root.unmount();
});
