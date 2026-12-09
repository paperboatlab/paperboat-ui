// The runtimes peek as Julix and Malachite feed it from paperboatd (paperboat-ui#160): a session as a row, and the
// hook that asks only while the peek is open, keeps the last error and asks again after an action.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
const dom = new JSDOM("<!doctype html><div id=r></div>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const { sessionRuntime } = await import("../src/runtimes/runtimes.ts");
const { useRuntimesPeek } = await import("../src/runtimes/runtimesPeek.ts");

const session = {
  id: "s1",
  backend: "podman",
  state: "ready",
  uptime_s: 2520,
  idle_s: 30,
  stats: { cpu_percent: 4, memory_bytes: 3 << 20 },
};

test("a paperboatd session as the key's row: its id, how it runs, its times and memory", () => {
  const onInterrupt = () => {};
  assert.deepEqual(
    sessionRuntime(session, { name: "Julia 1.11.6", lang: "julia", busy: true, now: "cell [4]", onInterrupt }),
    {
      id: "s1",
      name: "Julia 1.11.6",
      lang: "julia",
      state: "busy",
      via: "podman",
      up: 2520,
      idle: 30,
      memory: 3 << 20,
      now: "cell [4]",
      onInterrupt,
    },
  );
  // no stats yet, and the app's own id for the row
  const r = sessionRuntime(
    { id: "s2", backend: "local", stats: null },
    { id: "jl", name: "Python 3.12", lang: "python", busy: false },
  );
  assert.deepEqual(r, {
    id: "jl",
    name: "Python 3.12",
    lang: "python",
    state: "idle",
    via: "local",
    up: undefined,
    idle: undefined,
    memory: undefined,
  });
});

async function mount(ask: () => Promise<unknown>) {
  let last!: ReturnType<typeof useRuntimesPeek<unknown>>;
  let version = 0;
  function Probe() {
    last = useRuntimesPeek(ask, version);
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  const settle = async (f: () => void = () => {}) =>
    act(async () => {
      f();
      await new Promise((r) => setTimeout(r, 0));
    });
  await settle(() => root.render(h(Probe)));
  return {
    get: () => last,
    settle,
    bump: () =>
      settle(() => {
        version++;
        root.render(h(Probe));
      }),
    unmount: () => act(() => root.unmount()),
  };
}

test("the peek asks paperboatd only while open, again on news, and keeps what failed", async () => {
  let n = 0,
    fail = false;
  const ask = async () => {
    n++;
    if (fail) throw new Error("paperboatd is not running");
    return { sessions: n };
  };
  const m = await mount(ask);
  assert.equal(n, 0, "closed: not asked");
  assert.equal(m.get().peek, null);
  await m.settle(() => m.get().onOpenChange(true));
  assert.equal(n, 1);
  assert.deepEqual(m.get().peek, { sessions: 1 });
  await m.bump();
  assert.equal(n, 2, "news while open: asked again");
  fail = true;
  await m.bump();
  assert.equal(m.get().error, "paperboatd is not running");
  assert.deepEqual(m.get().peek, { sessions: 2 }, "the last answer stays");
  fail = false;
  await m.settle(() => m.get().onOpenChange(false));
  await m.bump();
  assert.equal(n, 3, "news while closed: not asked");
  await m.settle(() => m.get().onOpenChange(true));
  assert.equal(n, 4, "opened again: asked again");
  assert.equal(m.get().error, "", "an answer clears the error");
  await m.unmount();
});

test("an action (interrupt, restart) runs, then the peek asks again; a failed one says why", async () => {
  let n = 0;
  const m = await mount(async () => ++n);
  await m.settle(() => m.get().onOpenChange(true));
  const ran: string[] = [];
  await m.settle(() =>
    m.get().act(async () => {
      ran.push("restart");
    }),
  );
  assert.deepEqual(ran, ["restart"]);
  assert.equal(m.get().peek, 2);
  await m.settle(() =>
    m.get().act(async () => {
      throw new Error("no session");
    }),
  );
  assert.equal(m.get().error, "no session");
  assert.equal(m.get().peek, 3, "asked again after a failed one too");
  await m.unmount();
});
