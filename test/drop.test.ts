import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Dropped,
  droppedItems,
  numbered,
  runDrop,
  sendInParts,
  type TreeDrops,
  writeDrop,
} from "../src/files/drop.ts";
import { FileHistory, type FileOps, stepLabel } from "../src/files/history.ts";
import type { ToastNews } from "../src/feedback/toastModel.ts";

// What a drop from outside brings and how it is written and told (drop.ts), with no browser: the entries a folder hands
// over in batches, the free names, refusals by name, Stop, and the one step of Files' history.

const file = (name: string, size = 3) => new File(["x".repeat(size)], name);
const f = (name: string, size = 3): Dropped => ({ name, file: file(name, size), kids: [] });
const folder = (name: string, ...kids: Dropped[]): Dropped => ({ name, file: null, kids });

/** A file's entry as a browser gives it: `read` false for one it won't hand over. */
const fileEntry = (name: string, read = true) =>
  ({
    name,
    isFile: true,
    file: (got: (f: File) => void, failed: (e: Error) => void) => (read ? got(file(name)) : failed(new Error("no"))),
  }) as unknown as FileSystemEntry;
/** A folder's entry, handing over what it holds 100 at a time, as Chromium does. */
const dirEntry = (name: string, kids: FileSystemEntry[]) =>
  ({
    name,
    isFile: false,
    createReader() {
      let at = 0;
      return {
        readEntries: (got: (e: FileSystemEntry[]) => void) => got(kids.slice(at, (at += 100))),
      };
    },
  }) as unknown as FileSystemEntry;
const dataOf = (entries: (FileSystemEntry | null)[], files: (File | null)[] = []) =>
  ({
    items: entries.map((e, i) => ({ kind: "file", webkitGetAsEntry: () => e, getAsFile: () => files[i] ?? null })),
    files: files.filter(Boolean),
  }) as unknown as DataTransfer;

test("a name that is there gets the next number, before a file's extension, after a folder's name", () => {
  assert.deepEqual(
    [1, 2, 3].map((n) => numbered("motor.stl", n, false)),
    ["motor.stl", "motor 2.stl", "motor 3.stl"],
  );
  assert.equal(numbered("meshes.v2", 2, true), "meshes.v2 2");
  assert.equal(numbered(".env", 2, false), ".env 2");
  assert.equal(numbered("README", 2, false), "README 2");
});

test("a folder is read through all its batches; a picture with no entry is its bytes", async () => {
  const many = Array.from({ length: 250 }, (_, i) => fileEntry(`p${i}.stl`));
  const items = await droppedItems(
    dataOf([dirEntry("parts", [...many, dirEntry("empty", [])]), null], [null, file("shot.png")]),
  );
  assert.deepEqual(
    items.map((d) => [d.name, d.file?.name ?? null, d.kids.length]),
    [
      ["parts", null, 251],
      ["shot.png", "shot.png", 0],
    ],
  );
  assert.deepEqual(
    items[0].kids.slice(0, 3).map((d) => d.name),
    ["empty", "p0.stl", "p1.stl"],
  );
});

test("a file its entry won't hand over is the drop's own file, else said as unread", async () => {
  const items = await droppedItems(
    dataOf([fileEntry("a.md", false), dirEntry("in", [fileEntry("b.md", false)])], [file("a.md"), null]),
  );
  assert.equal(items[0].file?.name, "a.md");
  assert.equal(items[1].kids[0].lost, "it couldn't be read");
});

test("folders that go on for ever stop", async () => {
  const loop: FileSystemEntry = dirEntry("loop", []);
  Object.assign(loop, {
    createReader() {
      let done = false;
      return {
        readEntries: (got: (e: FileSystemEntry[]) => void) => got(done ? [] : ((done = true), [loop])),
      };
    },
  });
  let at = (await droppedItems(dataOf([loop])))[0],
    depth = 0;
  while (at.kids.length) {
    at = at.kids[0];
    depth++;
  }
  assert.equal(depth, 40);
  assert.equal(at.lost, "its folders go too deep");
});

/** A write into a set of names, one name whatever its case. */
const disk = (there: string[] = [], refuse: Record<string, string> = {}) => {
  const names = new Set(there.map((p) => p.toLowerCase()));
  const written: string[] = [];
  const write = async (path: string, file: File | null) => {
    const why = refuse[path];
    if (why) throw new Error(why);
    if (names.has(path.toLowerCase())) throw Object.assign(new Error(`${path} is there`), { reason: "taken" });
    names.add(path.toLowerCase());
    written.push(file ? path : `${path}/`);
  };
  return { write, written };
};
const running = () => new AbortController().signal;

test("the names known and the ones the disk says are taken are passed over, never written over", async () => {
  const d = disk(["m/Motor.stl", "m/parts"]);
  const done = await writeDrop([f("motor.stl"), f("motor.stl"), folder("parts", f("a.stl"))], "m", d.write, {
    signal: running(),
    taken: ["motor 2.stl"],
  });
  assert.deepEqual(d.written, ["m/motor 3.stl", "m/motor 4.stl", "m/parts 2/", "m/parts 2/a.stl"]);
  assert.deepEqual(
    done.added.map((a) => [a.path, a.folder]),
    [
      ["m/motor 3.stl", false],
      ["m/motor 4.stl", false],
      ["m/parts 2", true],
    ],
  );
});

test("what is refused is said by its name from the top, and the rest still come", async () => {
  const d = disk([], { "parts/big.bin": "it is over 100 MB", shut: "you may not write here" });
  const unread = f("gone.txt");
  unread.file!.slice = () => ({ arrayBuffer: () => Promise.reject(new Error("NotReadableError")) }) as unknown as Blob;
  const done = await writeDrop(
    [folder("parts", f("big.bin"), f("ok.stl"), unread), folder("shut", f("never.md")), f("after.md")],
    "",
    d.write,
    { signal: running() },
  );
  assert.deepEqual(d.written, ["parts/", "parts/ok.stl", "after.md"]);
  assert.deepEqual(done.failed, [
    { name: "parts/big.bin", why: "it is over 100 MB" },
    { name: "parts/gone.txt", why: "it couldn't be read" },
    { name: "shut", why: "you may not write here" },
  ]);
});

test("Stop ends it after what is whole, and the one in hand is no failure", async () => {
  const stop = new AbortController();
  const written: string[] = [];
  const said: [number, number][] = [];
  const done = await writeDrop(
    [f("a", 10), f("b", 20), f("c", 30)],
    "",
    async (path, _file, job) => {
      if (path === "b") {
        job.sent(5);
        stop.abort();
        throw new Error("stopped");
      }
      written.push(path);
    },
    { signal: stop.signal, progress: (bytes, files) => said.push([bytes, files]) },
  );
  assert.deepEqual(written, ["a"]);
  assert.deepEqual(done, { added: [{ path: "a", expect: undefined, folder: false }], failed: [], stopped: true });
  assert.deepEqual(said.at(-1), [15, 1]);
});

/** A tree's drops over `disk`, what it says, and the steps' undo. */
function kit(write: TreeDrops["write"]) {
  const said: (ToastNews & { id?: number })[] = [];
  const trashed: string[] = [];
  const ops: FileOps = {
    move: async () => {},
    trash: async (path) => (trashed.push(path), { id: `t${trashed.length}`, path }),
    restore: async (_id, to) => ({ path: to }),
  };
  const history = new FileHistory(ops, { show: (n) => said.push(n) });
  const added: string[][] = [];
  const drops: TreeDrops = { write, history, added: (p) => added.push(p) };
  const words = () => said.map((n) => [n.title, n.detail].filter(Boolean).join(" | "));
  return { drops, history, said, words, trashed, added };
}
const into = { path: "meshes", name: "meshes", taken: ["motor.stl"] };
const data = (...names: string[]) => dataOf(names.map((n) => fileEntry(n)));

test("a drop is one message and one step of Files' history, told to the app once", async () => {
  const k = kit(disk(["meshes/motor.stl"]).write);
  assert.deepEqual(await runDrop(k.drops, data("motor.stl"), into), ["meshes/motor 2.stl"]);
  assert.deepEqual(k.words(), ["motor 2.stl added to meshes"]);
  assert.deepEqual(k.added, [["meshes/motor 2.stl"]]);
  assert.deepEqual(
    k.said[0].actions?.map((a) => a.label),
    ["Undo"],
  );
  await runDrop(k.drops, data("a.stl", "b.stl", "c.stl"), into);
  assert.equal(k.words().at(-1), "3 files added to meshes");
  assert.equal(k.history.label().undo, "Undo adding 3 files");
  await k.history.undo();
  assert.deepEqual(k.trashed, ["meshes/c.stl", "meshes/b.stl", "meshes/a.stl"]);
  assert.equal(k.words().at(-1), "Moved 3 files to the trash | in the trash");
  await k.history.redo();
  assert.equal(k.words().at(-1), "3 files added to meshes");
  assert.equal(k.history.size, 2);
});

test("folders among what was dropped make them items, and one folder is told by its name", async () => {
  const k = kit(disk().write);
  await runDrop(k.drops, dataOf([dirEntry("parts", [fileEntry("a")]), fileEntry("b")]), into);
  assert.deepEqual(k.words(), ["2 items added to meshes"]);
  await runDrop(k.drops, dataOf([dirEntry("drawings", [])]), into);
  assert.equal(k.words().at(-1), "drawings added to meshes");
  assert.equal(stepLabel({ kind: "create", items: [{ path: "x" }] }), "new x", "a new file says what it did");
});

test("a file's stamp is kept for its Undo, a folder's is not: what it holds came after it", async () => {
  const k = kit(async (path) => ({ path, expect: `stamp of ${path}` }));
  await runDrop(k.drops, dataOf([dirEntry("parts", [fileEntry("a")]), fileEntry("b")]), into);
  const asked: unknown[] = [];
  k.history.ops.trash = async (path, expect) => (asked.push([path, expect]), { id: path, path });
  await k.history.undo();
  assert.deepEqual(asked, [
    ["meshes/b", "stamp of meshes/b"],
    ["meshes/parts", undefined],
  ]);
});

test("one refused is named beside what came; all refused leaves no step", async () => {
  const k = kit(disk([], { "meshes/big": "the disk is full", "meshes/huge": "it is over 100 MB" }).write);
  await runDrop(k.drops, data("big", "ok"), into);
  assert.deepEqual(k.words(), ["ok added to meshes", "Couldn't add big | the disk is full"]);
  assert.deepEqual(await runDrop(k.drops, data("big", "huge"), into), []);
  assert.equal(k.words().at(-1), "Couldn't add 2 files | big: the disk is full");
  assert.deepEqual(
    k.said.at(-1)!.actions?.map((a) => a.label),
    ["Details"],
  );
  assert.equal(k.history.size, 1);
  assert.equal(k.added.length, 1);
});

test("Learn more is the app's own message's where its refusal is why nothing came", async () => {
  const k = kit(async (path) => {
    if (path.endsWith(".mo")) throw Object.assign(new Error("it is there already"), { msg: "app.msg.there" });
    if (path.endsWith("big")) throw new Error("the disk is full");
  });
  await runDrop(k.drops, data("Tank.mo"), into);
  assert.equal(k.said.at(-1)!.msg, "app.msg.there");
  await runDrop(k.drops, data("Tank.mo", "Pipe.mo"), into);
  assert.equal(k.said.at(-1)!.msg, "app.msg.there", "both for the one reason");
  await runDrop(k.drops, data("Tank.mo", "big"), into);
  assert.equal(k.said.at(-1)!.msg, "kit.msg.not-added", "two reasons: the drop's own page");
  await runDrop(k.drops, data("big"), into);
  assert.equal(k.said.at(-1)!.msg, "kit.msg.not-added");
});

test("a long drop shows its progress, which its Stop ends and its closing quiets", async () => {
  const slow: TreeDrops["write"] = (_path, _file, job) =>
    new Promise((done, failed) => {
      job.signal.addEventListener("abort", () => failed(new Error("stopped")));
      setTimeout(done, 900);
    });
  const k = kit(slow);
  const run = runDrop(k.drops, data("a.stl", "b.stl"), into);
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(k.words(), ["Adding 2 files to meshes | 0 of 2 files · 0 B of 6 B"]);
  assert.equal(k.said[0].state, "working");
  k.said[0].actions![0].run();
  assert.deepEqual(await run, []);
  assert.equal(k.words().at(-1), "Stopped adding 2 files | nothing was added");
  assert.notEqual(k.said.at(-1)!.id, k.said[0].id, "a toast of its own: the one with Stop is leaving");

  const q = kit(slow);
  const second = runDrop(q.drops, data("a.stl", "b.stl"), into);
  await new Promise((r) => setTimeout(r, 500));
  q.said[0].closed!();
  await second;
  assert.equal(q.said.length, 2, "the progress stays closed, the end is still said");
});

test("another folder or hub opened meanwhile: said, but no step of its history", async () => {
  const k = kit(async () => k.history.clear());
  await runDrop(k.drops, data("a.stl"), into);
  assert.deepEqual(k.words(), ["a.stl added to meshes"]);
  assert.equal(k.history.size, 0);
});

test("another folder or hub opened meanwhile: what is left isn't written into it", async () => {
  const asked: string[] = [];
  const k = kit(async (path, _file, job) => {
    asked.push(path);
    if (asked.length < 2) return;
    k.history.clear();
    assert.ok(job.signal.aborted, "the one in hand is stopped at once");
    throw new Error("stopped");
  });
  await runDrop(k.drops, data("a.stl", "b.stl", "c.stl"), into);
  assert.deepEqual(asked, ["meshes/a.stl", "meshes/b.stl"]);
  assert.deepEqual(k.words(), ["a.stl added to meshes | stopped: the rest was not added"]);
  assert.equal(k.history.size, 0);

  const q = kit(async () => assert.fail("nothing is asked for"));
  const early = runDrop(q.drops, data("a.stl"), into);
  q.history.clear();
  assert.deepEqual(await early, []);
  assert.deepEqual(q.words(), []);
});

/** A stand-in for the browser's XMLHttpRequest, under `sendInParts`: `answer` says what each request gets. */
function server(answer: (url: URL) => number | "cut" = () => 200) {
  const asked: string[] = [],
    ids = new Set<string | null>();
  class Fake {
    upload: { onprogress?: (e: { loaded: number }) => void } = {};
    onload?: () => void;
    onerror?: () => void;
    onabort?: () => void;
    status = 0;
    response = new Blob(["{}"]);
    responseType = "";
    url = "";
    over = false;
    open(_method: string, url: string) {
      this.url = url;
    }
    setRequestHeader() {}
    getResponseHeader() {
      return null;
    }
    abort() {
      this.over = true;
      this.onabort?.();
    }
    send(body: Blob) {
      queueMicrotask(() => {
        const u = new URL(this.url, "http://x");
        const q = u.searchParams;
        ids.add(q.get("id"));
        asked.push(q.has("stop") ? "stop" : `${q.get("path")} at ${q.get("at")} of ${q.get("size")}: ${body.size}`);
        this.upload.onprogress?.({ loaded: body.size });
        const got = answer(u);
        if (this.over) return;
        if (got === "cut") return this.onerror?.();
        this.status = got;
        this.onload?.();
      });
    }
  }
  const was = globalThis.XMLHttpRequest;
  globalThis.XMLHttpRequest = Fake as unknown as typeof XMLHttpRequest;
  return { asked, ids, back: () => void (globalThis.XMLHttpRequest = was) };
}

test("a file in parts: one request after another under one id, the last one's answer the file's", async () => {
  const s = server();
  try {
    const sent: number[] = [];
    const r = await sendInParts("/add?path=a.stl", file("a.stl", 10), { part: 4, sent: (b) => sent.push(b) });
    assert.equal(r.status, 200);
    assert.deepEqual(s.asked, ["a.stl at 0 of 10: 4", "a.stl at 4 of 10: 4", "a.stl at 8 of 10: 2"]);
    assert.equal(s.ids.size, 1);
    assert.deepEqual(sent, [4, 8, 10]);
    s.asked.length = 0;
    await sendInParts("/add?path=empty", file("empty", 0), { part: 4 });
    assert.deepEqual(s.asked, ["empty at 0 of 0: 0"]);
  } finally {
    s.back();
  }
});

test("a part refused, cut off or stopped ends it, and the server is told to take the half away", async () => {
  const stop = new AbortController();
  let fate: (at: string | null) => number | "cut" = () => 409;
  const s = server((u) => (u.searchParams.has("stop") ? 200 : fate(u.searchParams.get("at"))));
  const send = () => sendInParts("/add?path=a", file("a", 10), { part: 4, signal: stop.signal });
  try {
    assert.equal((await send()).status, 409);
    assert.deepEqual(s.asked, ["a at 0 of 10: 4"], "nothing was made, nothing to take away");
    s.asked.length = 0;
    fate = (at) => (at === "4" ? 507 : 200);
    assert.equal((await send()).status, 507);
    assert.deepEqual(s.asked, ["a at 0 of 10: 4", "a at 4 of 10: 4", "stop"]);
    s.asked.length = 0;
    fate = (at) => (at === "4" ? "cut" : 200);
    await assert.rejects(send(), /didn't answer/);
    assert.equal(s.asked.at(-1), "stop");
    s.asked.length = 0;
    fate = (at) => {
      if (at === "4") stop.abort();
      return 200;
    };
    await assert.rejects(send(), { name: "AbortError" });
    assert.deepEqual(s.asked, ["a at 0 of 10: 4", "a at 4 of 10: 4", "stop"]);
  } finally {
    s.back();
  }
});
