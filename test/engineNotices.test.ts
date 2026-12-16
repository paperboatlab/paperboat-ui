// The engine's toasts (src/runtimes/engineNotices.ts): each state of paperboat's docs/control.md "Events" says its words
// once, and the machine is made only by the key.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ENGINE_MESSAGES } from "../src/feedback/engineMessages.ts";
import { KIT_MESSAGES } from "../src/feedback/catalogue.ts";
import { createEngineNotices, engineEventOf, runtimeTitle, type EngineEvent } from "../src/runtimes/engineNotices.ts";
import type { ToastNews } from "../src/feedback/toastModel.ts";

type Shown = ToastNews & { id: number };
function rig(
  options: {
    app?: string;
    mac?: boolean;
    make?: () => Promise<unknown>;
    retry?: (runtime: string) => (() => unknown) | undefined;
  } = {},
) {
  const shown: Shown[] = [];
  const dismissed: number[] = [];
  const notices = createEngineNotices(
    {
      show: (t) => void shown.push(t),
      dismiss: (id) => void dismissed.push(id),
      makeMachine: options.make,
      retry: options.retry,
      app: options.app,
      mac: options.mac ?? true,
      progressMs: 0,
    },
    new Set(),
  );
  const say = (event: string, rest: Record<string, unknown> = {}) => notices.handle({ event, ...rest });
  return { shown, dismissed, say, said: notices.said, last: () => shown[shown.length - 1] };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test("starting is one working toast, and it is gone when the engine has started", () => {
  const r = rig();
  r.say("engine.starting", { engine: "podman", machine: "podman-machine-default" });
  assert.equal(r.last().title, "Starting Podman");
  assert.equal(r.last().state, "working");
  r.say("engine.started", { engine: "podman", machine: "podman-machine-default" });
  assert.deepEqual(r.dismissed, [r.shown[0].id]);
  assert.equal(r.last().id, r.shown[0].id);
});

test("a failed start says why in the engine's words, and what to do, on the starting toast", () => {
  const r = rig();
  r.say("engine.starting", { engine: "podman", machine: "podman-machine-default" });
  r.say("engine.start_failed", {
    engine: "podman",
    machine: "podman-machine-default",
    error: "Error: not enough memory",
  });
  const t = r.last();
  assert.equal(t.id, r.shown[0].id);
  assert.equal(t.state, "failed");
  assert.equal(t.title, "Podman didn't start");
  assert.match(t.detail!, /^Error: not enough memory · Run podman machine start podman-machine-default in a terminal/);
});

test("a missing machine is offered once, with a key, and never made without it", async () => {
  let made = 0;
  const r = rig({ make: async () => void made++ });
  const e = { engine: "podman", download: "936 MB", disk: "11 GB", command: "paperboat runtime machine init" };
  r.say("engine.machine_missing", e);
  r.say("engine.machine_missing", e);
  assert.equal(r.shown.length, 1);
  assert.equal(r.last().title, "Podman needs its virtual machine (a 936 MB download)");
  assert.equal(r.last().actions?.[0].label, "Make the machine");
  r.say("engine.starting", { engine: "docker" });
  r.say("runtime.started", { runtime: "julia@1.11.9", why_native: "podman has no machine yet" });
  await tick();
  assert.equal(made, 0);
});

test("the key makes the machine: its progress, then done", async () => {
  let finish!: () => void;
  const r = rig({ make: () => new Promise<void>((ok) => (finish = ok)) });
  r.say("engine.machine_missing", { engine: "podman", download: "936 MB", disk: "11 GB" });
  r.last().actions![0].run();
  assert.equal(r.last().title, "Making Podman's virtual machine");
  assert.equal(r.last().state, "working");
  r.say("machine.progress", { stream: "stderr", line: "Copying blob 4 of 9" });
  await tick();
  assert.equal(r.last().detail, "Copying blob 4 of 9");
  finish();
  await tick();
  assert.equal(r.last().title, "Podman's virtual machine is made");
  assert.equal(r.last().state, "done");
});

test("a machine that couldn't be made says why, and is offered again", async () => {
  const r = rig({ make: () => Promise.reject(new Error("no network")) });
  r.say("engine.machine_missing", { engine: "podman" });
  r.last().actions![0].run();
  await tick();
  assert.equal(r.last().state, "failed");
  assert.equal(r.last().detail, "no network");
  const before = r.shown.length;
  r.say("engine.machine_missing", { engine: "podman" });
  assert.equal(r.shown.length, before + 1);
});

test("an app that can't make the machine gives the command", () => {
  const r = rig();
  r.say("engine.machine_missing", { engine: "podman", command: "paperboat runtime machine init" });
  assert.equal(r.last().actions, undefined);
  assert.match(r.last().detail!, /Run paperboat runtime machine init in a terminal/);
});

test("a machine made elsewhere takes the offer away", () => {
  const r = rig({ make: async () => {} });
  r.say("engine.machine_missing", { engine: "podman" });
  const offer = r.shown[0].id;
  r.say("engine.machine_made", { engine: "podman", machine: "podman-machine-default" });
  assert.ok(r.dismissed.includes(offer));
  assert.equal(r.last().state, "done");
});

test("a lease that runs natively says why once per app start, not at every cell", () => {
  const r = rig({ app: "malachite" });
  const started = (owner: string, why = "podman's machine default didn't start: boom") =>
    r.say("runtime.started", { runtime: "julia@1.11.9", owner, why_native: why });
  started("malachite:hub");
  started("malachite:hub");
  started("malachite:other-hub");
  started("julix:/tmp/x");
  r.say("runtime.started", { runtime: "julia@1.11.9", owner: "malachite:hub", why_native: "" });
  assert.equal(r.shown.length, 1);
  assert.equal(r.last().title, "Julia 1.11.9 runs on this computer, not in a container");
  assert.equal(r.last().detail, "podman's machine default didn't start: boom");
  started("malachite:hub", "docker isn't running: open Docker Desktop");
  assert.equal(r.shown.length, 2);
});

test("a failed download, an emulated runtime, packages for the host only", () => {
  const r = rig();
  r.say("runtime.pull_failed", { runtime: "python@3.13", error: "connection refused" });
  assert.equal(r.last().title, "Couldn't download the Python 3.13 runtime");
  assert.equal(r.last().state, "failed");
  r.say("runtime.emulated", { runtime: "julia@1.11.9", emulated: "amd64 on arm64", message: "x" });
  r.say("runtime.emulated", { runtime: "julia@1.11.9", emulated: "amd64 on arm64", message: "x" });
  r.say("packages.native_only", {
    runtime: "python@3.13",
    project: "/p",
    message: "numpy was added for sessions natively",
  });
  assert.deepEqual(
    r.shown.map((t) => t.state),
    ["failed", "warning", "warning"],
  );
  assert.equal(r.last().detail, "numpy was added for sessions natively");
});

// paperboat-ui#444: one failed download is one toast, in plain words, gone once it is over.
const NO_HOST =
  'Error: unable to copy from source docker://julia@sha256:9c1a: initializing source docker://julia@sha256:9c1a: pinging container registry registry-1.docker.io: Get "https://registry-1.docker.io/v2/": dial tcp: lookup registry-1.docker.io: no such host';
const DENIED =
  "Error: unable to copy from source docker://julia@sha256:9c1a: initializing image source: reading manifest: unauthorized: access to the resource is denied";

test("a failed download says why in plain words: no server reached, else the cause at the line's end", () => {
  const r = rig();
  r.say("runtime.pull_failed", { runtime: "julia@1.11.9", error: NO_HOST });
  assert.equal(r.last().detail, "The download server can't be reached · Check the network, then try again");
  r.say("runtime.pull_failed", { runtime: "julia@1.11.9", error: DENIED });
  assert.equal(r.last().detail, "unauthorized: access to the resource is denied · Check the network, then try again");
});

test("said: the app's own toast of the same failure is left out, and of no other", () => {
  const r = rig();
  const failure = `pull of docker.io/library/julia@sha256:9c1a failed: ${NO_HOST}`;
  assert.equal(r.said(failure), false, "not said yet: the app says it");
  r.say("runtime.pull_failed", { runtime: "julia@1.11.9", error: NO_HOST });
  assert.equal(r.said(failure), true);
  assert.equal(r.said("paperboatd isn't installed"), false);
  assert.equal(r.said(`pull of docker.io/library/python@sha256:1f failed: ${DENIED}`), false);
});

test("the toast goes when the download begins again or the runtime starts, not another's", () => {
  for (const over of ["runtime.pulling", "runtime.pulled", "runtime.started"]) {
    const r = rig({ mac: false });
    r.say("runtime.pull_failed", { runtime: "julia@1.11.9", error: NO_HOST });
    const id = r.last().id;
    r.say(over, { runtime: "python@3.13" });
    assert.deepEqual(r.dismissed, [], `${over} of another runtime`);
    r.say(over, { runtime: "julia@1.11.9" });
    assert.deepEqual(r.dismissed, [id], over);
    assert.equal(r.said(`pull of x failed: ${NO_HOST}`), false, "over");
  }
});

test("an app that can start it again gives the toast a Retry key, for its own runtime only", () => {
  let again = 0;
  const r = rig({ retry: (runtime) => (runtime.startsWith("julia@") ? () => again++ : undefined) });
  r.say("runtime.pull_failed", { runtime: "julia@1.11.9", error: NO_HOST });
  assert.deepEqual(
    r.last().actions?.map((a) => a.label),
    ["Retry"],
  );
  r.last().actions?.[0].run();
  assert.equal(again, 1);
  r.say("runtime.pull_failed", { runtime: "python@3.13", error: NO_HOST });
  assert.equal(r.last().actions, undefined);
});

test("every engine message is in the kit's catalogue with its words and fix", () => {
  const ids = new Set<string>(KIT_MESSAGES.map((m) => m.id));
  for (const m of ENGINE_MESSAGES) assert.ok(ids.has(m.id) && m.meaning && m.fix, m.id);
  assert.equal(new Set(KIT_MESSAGES.map((m) => m.id)).size, KIT_MESSAGES.length);
});

test("a server's message is paperboatd's event when it is typed runtime", () => {
  const e: EngineEvent = { event: "engine.starting", engine: "podman" };
  assert.deepEqual(engineEventOf({ type: "runtime", event: e }), e);
  assert.equal(engineEventOf({ type: "session" }), undefined);
  assert.equal(engineEventOf(null), undefined);
});

test("the reason a lease runs natively is said on a Mac only", () => {
  const why = "no podman or docker is installed: install podman (podman.io)";
  const linux = rig({ mac: false });
  linux.say("runtime.started", { runtime: "python@3.12", owner: "x:y", why_native: why });
  assert.equal(linux.shown.length, 0);
  linux.say("runtime.pull_failed", { runtime: "python@3.12", error: "no network" });
  linux.say("runtime.emulated", { runtime: "python@3.12", emulated: "amd64 on arm64" });
  linux.say("packages.native_only", { runtime: "python@3.12", project: "/p", message: "m" });
  assert.equal(linux.shown.length, 3);
  const mac = rig({ mac: true });
  mac.say("runtime.started", { runtime: "python@3.12", owner: "x:y", why_native: why });
  assert.equal(mac.shown.length, 1);
});

test("a runtime's id is named as its runtime.toml names it: julia, python, omc", () => {
  assert.equal(runtimeTitle("julia@1.11.9"), "Julia 1.11.9");
  assert.equal(runtimeTitle("python@3.12"), "Python 3.12");
  assert.equal(runtimeTitle("omc@1.27.1"), "OpenModelica 1.27.1");
  assert.equal(runtimeTitle("omc"), "OpenModelica");
});
