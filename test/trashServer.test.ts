// The trash, written once for every app's server (paperboat-ui#205): `<trash>/<id>/<path>` plus `trashed.json`, restore
// where it was (beside a newcomer as "name (restored)"), delete forever, clear old entries, and the disk check that
// undo and redo rely on: a stamp of what an action left behind, compared before anything changes. On a real folder.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { FolderTrash, TrashError, moveChecked, sameStamp, stampOf } from "../src/trash-server.js";

fs.mkdirSync("node_modules/.cache", { recursive: true });
function folder(files: Record<string, string>) {
  const root = fs.mkdtempSync(path.resolve("node_modules/.cache/trash-"));
  for (const [p, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.writeFileSync(path.join(root, p), text);
  }
  const trash = new FolderTrash({ root, dir: path.join(root, ".julix/trash"), actor: "Julix" });
  return {
    root,
    trash,
    read: (p: string) => fs.readFileSync(path.join(root, p), "utf8"),
    has: (p: string) => fs.existsSync(path.join(root, p)),
    done: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}
/** Whether the disk the tests write to is case-insensitive (macOS's, by default): A.jl is a.jl there. */
const caseInsensitive = (() => {
  const f = folder({ "case.jl": "" });
  const yes = f.has("CASE.jl");
  f.done();
  return yes;
})();
const reason = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    assert.ok(e instanceof TrashError);
    return [e.reason, e.message, e.status];
  }
  return null;
};

test("Move to trash: <trash>/<id>/<path> and trashed.json; the list newest first; restore where it was", () => {
  const f = folder({ "data/data.csv": "x,y", "old-fit.jl": "f" });
  const a = f.trash.put("data/data.csv", { now: new Date("2026-12-06T10:00:00Z") });
  const b = f.trash.put("old-fit.jl", { now: new Date("2026-12-06T11:00:00Z") });
  assert.equal(f.has("data/data.csv"), false);
  assert.equal(fs.readFileSync(path.join(f.root, ".julix/trash", a.id, "data/data.csv"), "utf8"), "x,y");
  const meta = JSON.parse(fs.readFileSync(path.join(f.root, ".julix/trash", a.id, "trashed.json"), "utf8"));
  assert.equal(typeof meta.seq, "number", "the order it was put in, for a tie in the time");
  delete meta.seq;
  assert.deepEqual(meta, { path: "data/data.csv", kind: "file", time: "2026-12-06T10:00:00.000Z", actor: "Julix" });
  assert.deepEqual(
    f.trash.list().map((t) => t.path),
    ["old-fit.jl", "data/data.csv"],
  );
  assert.notEqual(a.id, b.id);
  // the same moment twice, after the first entry left: still a new id (an undo step holding the first must not reach it)
  const at = new Date("2026-12-06T12:00:00Z");
  fs.writeFileSync(path.join(f.root, "x.jl"), "1");
  const x1 = f.trash.put("x.jl", { now: at });
  f.trash.restore(x1.id);
  const x2 = f.trash.put("x.jl", { now: at });
  assert.notEqual(x1.id, x2.id);
  assert.deepEqual(reason(() => f.trash.restore(x1.id))?.[0], "trash-gone");
  f.trash.restore(x2.id);
  fs.rmSync(path.join(f.root, "x.jl"));
  fs.rmSync(path.join(f.root, "data"), { recursive: true });
  const back = f.trash.restore(a.id);
  assert.equal(back.path, "data/data.csv", "its folder made again");
  assert.equal(f.read("data/data.csv"), "x,y");
  assert.ok(back.expect, "a stamp for the redo");
  assert.deepEqual(
    f.trash.list().map((t) => t.path),
    ["old-fit.jl"],
  );
  f.done();
});

test('restore beside a newcomer that took its name, as "name (restored)"', () => {
  const f = folder({ "fit.jl": "old" });
  const { id } = f.trash.put("fit.jl");
  fs.writeFileSync(path.join(f.root, "fit.jl"), "new");
  assert.equal(f.trash.restore(id).path, "fit (restored).jl");
  const again = f.trash.put("fit.jl");
  fs.writeFileSync(path.join(f.root, "fit.jl"), "newer"); // fit.jl and fit (restored).jl both taken
  assert.equal(f.trash.restore(again.id).path, "fit (restored 2).jl");
  f.done();
});

test("a trash entry gone (deleted forever, emptied) is a refusal that says so", () => {
  const f = folder({ "a.jl": "a", "b.jl": "b", "c.jl": "c" });
  const a = f.trash.put("a.jl");
  f.trash.put("b.jl");
  f.trash.put("c.jl");
  f.trash.purge(a.id);
  assert.deepEqual(
    reason(() => f.trash.restore(a.id)),
    ["trash-gone", "a.jl isn't in the trash any more", 410],
  );
  assert.equal(f.trash.purge().length, 2, "Empty trash");
  assert.deepEqual(f.trash.list(), []);
  assert.deepEqual(
    reason(() => f.trash.restore("../../etc")),
    ["trash-gone", "../../etc isn't in the trash any more", 410],
    "an id is a name, never a path",
  );
  f.done();
});

test("old entries are cleared: older than the keep, by the time they were trashed", () => {
  const f = folder({ "a.jl": "a", "b.jl": "b" });
  f.trash.put("a.jl", { now: new Date("2026-10-01T00:00:00Z") });
  f.trash.put("b.jl", { now: new Date("2026-12-01T00:00:00Z") });
  assert.equal(f.trash.clear(30 * 86400_000, new Date("2026-12-06T00:00:00Z")), 1);
  assert.deepEqual(
    f.trash.list().map((t) => t.path),
    ["b.jl"],
  );
  f.done();
});

test("a folder goes whole, and its stamp is its entries", () => {
  const f = folder({ "models/a.jl": "a", "models/b.jl": "b" });
  const s = stampOf(path.join(f.root, "models"));
  assert.deepEqual(s, { entries: ["a.jl", "b.jl"] });
  const { id } = f.trash.put("models");
  assert.equal(f.trash.list()[0].kind, "folder");
  f.trash.restore(id);
  assert.equal(f.read("models/b.jl"), "b");
  f.done();
});

test("the disk check: trash with an old stamp still trashes (nothing is lost) and says it changed", () => {
  const f = folder({ "fit (copy).jl": "f" });
  const before = stampOf(path.join(f.root, "fit (copy).jl"))!;
  assert.equal(sameStamp(before, stampOf(path.join(f.root, "fit (copy).jl"))), true);
  fs.writeFileSync(path.join(f.root, "fit (copy).jl"), "typed in it since");
  const r = f.trash.put("fit (copy).jl", { expect: before });
  assert.equal(r.changed, true);
  assert.deepEqual(
    reason(() => f.trash.put("nope.jl")),
    ["missing", "nope.jl isn't there now", 404],
  );
  f.done();
});

test("a checked move: a file in the way or a file gone refuses with nothing changed", () => {
  const f = folder({ "models/fit.jl": "f", "src/plots.jl": "p" });
  const r = moveChecked(f.root, "models/fit.jl", "src/fit.jl");
  assert.equal(f.read("src/fit.jl"), "f");
  assert.equal(r.changed, false);
  fs.writeFileSync(path.join(f.root, "models/fit.jl"), "another");
  assert.deepEqual(
    reason(() => moveChecked(f.root, "src/fit.jl", "models/fit.jl", r.expect)),
    ["taken", "models/fit.jl is there now", 409],
  );
  assert.equal(f.read("src/fit.jl"), "f", "nothing changed");
  assert.deepEqual(
    reason(() => moveChecked(f.root, "gone.jl", "x.jl")),
    ["missing", "gone.jl isn't there now", 404],
  );
  assert.deepEqual(
    reason(() => moveChecked(f.root, "src/plots.jl", "../out.jl")),
    ["refused", "../out.jl is outside the folder", 403],
  );
  f.done();
});

// data safety (the review of #208): what the user has is never overwritten or deleted for good by the trash, and the
// trash never reaches outside its folder
test("a root file or folder named trashed.json goes to the trash and comes back as it was", () => {
  const f = folder({ "trashed.json": '{"mine":true}' });
  const r = f.trash.put("trashed.json");
  assert.deepEqual(
    f.trash.list().map((t) => [t.path, t.kind]),
    [["trashed.json", "file"]],
  );
  f.trash.restore(r.id);
  assert.equal(f.read("trashed.json"), '{"mine":true}');
  fs.rmSync(path.join(f.root, "trashed.json"));
  fs.mkdirSync(path.join(f.root, "trashed.json"));
  fs.writeFileSync(path.join(f.root, "trashed.json/a"), "1"); // a folder of that name
  const d = f.trash.put("trashed.json");
  assert.equal(f.trash.list()[0].kind, "folder");
  f.trash.restore(d.id);
  assert.equal(f.read("trashed.json/a"), "1");
  f.done();
});

test("a file named Trashed.json goes to the trash whole on every disk, and comes back as it was", (t) => {
  const names = ["Trashed.json", "TRASHED.JSON", "tra\u200cshed.json", "tra\u017fhed.json"];
  if (process.platform !== "win32") names.push("trashed.json.", "Trashed.json ", "trashed.json::$DATA");
  for (const name of names) {
    const f = folder({ [name]: "mine" });
    t.after(f.done);
    const r = f.trash.put(name);
    const at = path.join(f.root, ".julix/trash", r.id);
    assert.equal(JSON.parse(fs.readFileSync(path.join(at, "trashed.json"), "utf8")).stored, `_/${name}`, name);
    assert.equal(fs.readFileSync(path.join(at, "_", name), "utf8"), "mine", name);
    assert.deepEqual(
      f.trash.list().map((e) => e.path),
      [name],
    );
    assert.equal(f.trash.restore(r.id).path, name);
    assert.equal(f.read(name), "mine", name);
  }
});

test("the entry's trashed.json is only ever written as a new file", (t) => {
  const f = folder({ "a.jl": "a", "other.json": "other" });
  t.after(f.done);
  const rename = fs.renameSync;
  // a link where the entry's own file goes, there by the time it is written
  t.mock.method(fs, "renameSync").mock.mockImplementationOnce((from, to) => {
    rename(from, to);
    fs.symlinkSync(path.join(f.root, "other.json"), path.join(path.dirname(String(to)), "trashed.json"));
  });
  assert.throws(() => f.trash.put("a.jl"), { code: "EEXIST" });
  assert.equal(f.read("other.json"), "other");
  assert.equal(f.read("a.jl"), "a", "back where it was");
  assert.deepEqual(f.trash.list(), []);
});

test("restore takes the entry's own file for no item, in any spelling; a real file of that name comes back", (t) => {
  const f = folder({ "a.jl": "a" });
  t.after(f.done);
  const r = f.trash.put("a.jl");
  const at = path.join(f.root, ".julix/trash", r.id),
    own = path.join(at, "trashed.json");
  fs.writeFileSync(own, JSON.stringify({ path: "a.jl", stored: "Trashed.json", kind: "file", time: "2026-12-01" }));
  const refused = () => assert.deepEqual(reason(() => f.trash.restore(r.id))?.[0], "refused");
  refused(); // nothing of that name beside it
  if (!caseInsensitive) fs.linkSync(own, path.join(at, "Trashed.json"));
  refused(); // the same file under that name, as a disk that doesn't tell case apart reads it
  assert.ok(fs.existsSync(own) && !f.has("a.jl"));
  if (caseInsensitive) return;
  // an entry made where the two names are two files (Linux): both there, and it restores
  fs.rmSync(path.join(at, "Trashed.json"));
  fs.writeFileSync(path.join(at, "Trashed.json"), "mine");
  fs.writeFileSync(own, JSON.stringify({ path: "Trashed.json", kind: "file", time: "2026-12-01" }));
  f.trash.restore(r.id);
  assert.equal(f.read("Trashed.json"), "mine");
});

test("an entry whose trashed.json has no time, or one that is no text, is listed with its folder's time", (t) => {
  const f = folder({ "a.jl": "a", "b.jl": "b", "c.jl": "c", "d.jl": "d" });
  t.after(f.done);
  const ids = ["a.jl", "b.jl", "c.jl", "d.jl"].map((p) => f.trash.put(p).id);
  const at = (id: string) => path.join(f.root, ".julix/trash", id);
  [undefined, 5, null].forEach((time, i) => {
    const file = path.join(at(ids[i]), "trashed.json"),
      { time: _, ...rest } = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...rest, ...(time === undefined ? {} : { time }) }));
  });
  const listed = new Map(f.trash.list().map((e) => [e.id, e]));
  assert.equal(listed.size, 4);
  for (const [i, p] of ["a.jl", "b.jl", "c.jl"].entries())
    assert.deepEqual(
      [listed.get(ids[i])?.path, listed.get(ids[i])?.time],
      [p, fs.statSync(at(ids[i])).mtime.toISOString()],
    );
  assert.equal(f.trash.restore(ids[0]).path, "a.jl");
  assert.equal(f.read("a.jl"), "a");
});

test("a symlink never leads the trash or a move outside the folder", () => {
  const f = folder({ "a.jl": "a" }),
    out = fs.mkdtempSync(path.resolve("node_modules/.cache/out-"));
  fs.writeFileSync(path.join(out, "secret.txt"), "s");
  fs.symlinkSync(out, path.join(f.root, "link"));
  assert.equal(reason(() => f.trash.put("link/secret.txt"))?.[0], "refused");
  assert.equal(reason(() => moveChecked(f.root, "a.jl", "link/a.jl"))?.[0], "refused");
  assert.equal(reason(() => moveChecked(f.root, "link/secret.txt", "s.txt"))?.[0], "refused");
  assert.ok(
    fs.existsSync(path.join(out, "secret.txt")) && f.has("a.jl") && !fs.existsSync(path.join(out, "a.jl")),
    "nothing moved",
  );
  // the link itself is the folder's: it goes to the trash as a link, and what it points to stays
  const r = f.trash.put("link");
  assert.ok(fs.existsSync(path.join(out, "secret.txt")));
  f.trash.restore(r.id);
  assert.ok(fs.lstatSync(path.join(f.root, "link")).isSymbolicLink());
  f.done();
  fs.rmSync(out, { recursive: true });
});

test("restore puts back what was trashed and deletes nothing else from the entry", () => {
  const f = folder({ "a.jl": "a" });
  const r = f.trash.put("a.jl"),
    at = path.join(f.root, ".julix/trash", r.id);
  fs.writeFileSync(path.join(at, "other.jl"), "keep me"); // an older entry held two files, or another app left one
  f.trash.restore(r.id);
  assert.equal(f.read("a.jl"), "a");
  assert.equal(fs.readFileSync(path.join(at, "other.jl"), "utf8"), "keep me");
  f.done();
});

test("a trashed.json whose path leaves its entry is refused, and nothing moves", () => {
  const f = folder({ "keep.jl": "k", "a.jl": "a" });
  const r = f.trash.put("a.jl"),
    at = path.join(f.root, ".julix/trash", r.id);
  for (const bad of ["../../../keep.jl", "/etc/passwd", "../" + r.id + "/a.jl/.."]) {
    fs.writeFileSync(
      path.join(at, "trashed.json"),
      JSON.stringify({ path: bad, kind: "file", time: "2026-12-06T10:00:00Z", actor: "" }),
    );
    assert.equal(reason(() => f.trash.restore(r.id, "restored.jl"))?.[0], "refused", bad);
  }
  assert.equal(f.read("keep.jl"), "k");
  assert.equal(fs.readFileSync(path.join(at, "a.jl"), "utf8"), "a", "the trashed file is still there");
  f.done();
});

test("nothing inside the trash itself goes to the trash or is restored into it", () => {
  const f = folder({ "a.jl": "a", "b.jl": "b" });
  const r = f.trash.put("a.jl");
  assert.equal(reason(() => f.trash.put(`.julix/trash/${r.id}/a.jl`))?.[0], "refused");
  assert.equal(reason(() => f.trash.put(".julix/trash"))?.[0], "refused");
  assert.equal(reason(() => f.trash.restore(r.id, ".julix/trash/x.jl"))?.[0], "refused");
  assert.equal(
    reason(() => moveChecked(f.root, "b.jl", ".julix/trash/b.jl", undefined, [f.trash.dir]))?.[0],
    "refused",
  );
  assert.ok(f.has("b.jl"));
  f.done();
});

test("a move: a broken symlink in the way is taken, a folder into itself is refused, the same file renamed is no clash", () => {
  const f = folder({ "a.jl": "a", "d/x.jl": "x" });
  fs.symlinkSync(path.join(f.root, "nowhere"), path.join(f.root, "b.jl"));
  assert.equal(reason(() => moveChecked(f.root, "a.jl", "b.jl"))?.[0], "taken");
  assert.equal(reason(() => moveChecked(f.root, "d", "d/e/d"))?.[0], "refused");
  fs.rmSync(path.join(f.root, "b.jl"));
  // the same file under two names: a case-insensitive disk (macOS's) sees A.jl as a.jl already, another is shown it
  if (!caseInsensitive) fs.linkSync(path.join(f.root, "a.jl"), path.join(f.root, "A.jl"));
  assert.equal(
    reason(() => moveChecked(f.root, "a.jl", "A.jl")),
    null,
  );
  f.done();
});

test("a case-insensitive disk: the trash in another case is still the trash, so nothing goes into it and emptying it loses nothing", {
  skip: !caseInsensitive && "the disk here tells A.jl from a.jl (it runs on macOS's)",
}, () => {
  const f = folder({ "a.jl": "a", "b.jl": "b", "c.jl": "c" });
  const r = f.trash.put("a.jl");
  // a move into an entry, named in another case: it would sit in that entry and go when the trash is emptied
  assert.equal(reason(() => f.trash.move("b.jl", `.JULIX/trash/${r.id}/b.jl`))?.[0], "refused");
  assert.equal(reason(() => f.trash.move("b.jl", `.julix/TRASH/${r.id}/b.jl`))?.[0], "refused");
  assert.equal(
    reason(() => moveChecked(f.root, "b.jl", ".Julix/Trash/b.jl", undefined, [f.trash.dir]))?.[0],
    "refused",
  );
  const c = f.trash.put("c.jl");
  assert.equal(reason(() => f.trash.restore(c.id, `.JULIX/trash/${r.id}/c.jl`))?.[0], "refused");
  assert.equal(reason(() => f.trash.put(".JULIX/trash"))?.[0], "refused");
  assert.equal(reason(() => f.trash.put(`.JULIX/trash/${r.id}/a.jl`))?.[0], "refused");
  f.trash.purge();
  assert.equal(f.read("b.jl"), "b", "b.jl never went into the trash");
  assert.deepEqual(fs.readdirSync(path.join(f.root, ".julix/trash")), []);
  // a newcomer in another case is still a newcomer: the restored file goes beside it, neither is overwritten
  const b = f.trash.put("b.jl");
  fs.writeFileSync(path.join(f.root, "B.jl"), "new");
  assert.equal(f.trash.restore(b.id).path, "b (restored).jl");
  assert.equal(f.read("B.jl"), "new");
  assert.equal(f.read("b (restored).jl"), "b");
  f.done();
});

test("a root of / still holds its paths (its own separator isn't doubled)", () => {
  const f = folder({ "a.jl": "a" }),
    rel = path.relative("/", f.root);
  moveChecked("/", `${rel}/a.jl`, `${rel}/b.jl`);
  assert.equal(f.read("b.jl"), "a");
  f.done();
});

test("a server's move goes through its trash: never into the trash, whatever the caller passes", () => {
  const f = folder({ "a.jl": "a" });
  f.trash.put("a.jl");
  fs.writeFileSync(path.join(f.root, "b.jl"), "b");
  assert.equal(reason(() => f.trash.move("b.jl", ".julix/trash/b.jl"))?.[0], "refused");
  assert.equal(reason(() => f.trash.move(".julix/trash", "t"))?.[0], "refused");
  const r = f.trash.move("b.jl", "c.jl");
  assert.equal(f.read("c.jl"), "b");
  assert.equal(r.changed, false);
  f.done();
});

test("a double extension stays whole beside a newcomer: archive (restored).tar.gz", () => {
  const f = folder({ "archive.tar.gz": "1" });
  const r = f.trash.put("archive.tar.gz");
  fs.writeFileSync(path.join(f.root, "archive.tar.gz"), "2");
  assert.equal(f.trash.restore(r.id).path, "archive (restored).tar.gz");
  f.done();
});

test("server code only: no page entry of the kit takes it in (it needs node:fs)", async () => {
  const { build } = await import("esbuild");
  const r = await build({
    stdin: {
      contents:
        'export * from "./src/index.ts"; export * from "./src/files/index.ts"; export * from "./src/editor/index.ts";',
      resolveDir: path.resolve("."),
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "browser",
    outdir: "out",
    write: false,
    metafile: true,
    jsx: "automatic",
    loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file" },
    external: ["react", "react-dom", "@xyflow/react"],
    logLevel: "silent",
  });
  assert.deepEqual(
    Object.keys(r.metafile.inputs).filter((i) => i.includes("trash-server")),
    [],
  );
});

test("plain JavaScript, so an app's server (run without a bundle) loads it from node_modules", async () => {
  const at = path.resolve("node_modules/.cache/nm/node_modules/@paperboatlab/ui/src");
  fs.mkdirSync(at, { recursive: true });
  fs.copyFileSync("src/trash-server.js", path.join(at, "trash-server.js"));
  fs.writeFileSync(path.join(at, "..", "package.json"), JSON.stringify({ name: "@paperboatlab/ui", type: "module" }));
  const mod = await import(pathToFileURL(path.join(at, "trash-server.js")).href);
  // `landing`, `real`, `remove` and `under` are for write-server.js; they have no types: not an app's
  const inner = ["landing", "real", "remove", "under"];
  assert.deepEqual(
    Object.keys(mod).sort(),
    ["FolderTrash", "TrashError", "moveChecked", "sameStamp", "stampOf", ...inner].sort(),
  );
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.deepEqual(pkg.exports["./trash-server"], {
    types: "./src/trash-server.d.ts",
    default: "./src/trash-server.js",
  });
});

test("the list breaks a same-millisecond tie by the order put in, newest first, whatever the ids' random part says (#212)", () => {
  const f = folder(Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i}.jl`, String(i)])));
  const now = new Date("2026-12-06T10:00:00.123Z"); // a multi-file Move to trash: every put in one millisecond
  const order = Array.from({ length: 12 }, (_, i) => f.trash.put(`f${i}.jl`, { now }).path);
  assert.deepEqual(
    f.trash.list().map((e) => e.path),
    order.reverse(),
    "the last one put first",
  );
  f.done();
});

test("an entry without a seq stays readable, and ties between such entries are still the same every time", () => {
  const f = folder({ "a.jl": "a", "b.jl": "b" });
  const now = new Date("2026-12-06T10:00:00.000Z");
  const a = f.trash.put("a.jl", { now }),
    b = f.trash.put("b.jl", { now });
  for (const e of [a, b]) {
    const file = path.join(f.root, ".julix/trash", e.id, "trashed.json");
    const m = JSON.parse(fs.readFileSync(file, "utf8"));
    delete m.seq;
    fs.writeFileSync(file, JSON.stringify(m));
  }
  const first = f.trash.list().map((e) => e.id);
  assert.equal(first.length, 2);
  assert.deepEqual(
    f.trash.list().map((e) => e.id),
    first,
  );
  assert.ok(f.trash.list().every((e) => e.seq === 0));
  f.done();
});

/** `fs[name]` failing as a full disk does, from its `from`th call; a write leaves the empty file it opened. */
function full(t: TestContext, name: "writeFileSync" | "mkdirSync" | "renameSync", code = "ENOSPC") {
  const real = fs[name] as (...a: unknown[]) => unknown;
  let failed = false;
  return t.mock.method(fs, name, ((...a: unknown[]) => {
    if (failed) return real(...a);
    failed = true;
    if (name === "writeFileSync") real(a[0], "");
    throw Object.assign(new Error(`${code}: no space left on device, ${name}`), { code });
  }) as never);
}
const inTrash = (root: string) => {
  const dir = path.join(root, ".julix/trash");
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
};

test("a Move to trash that fails leaves the file where it was, no entry, and says why (#455)", (t) => {
  for (const step of ["mkdirSync", "renameSync", "writeFileSync"] as const) {
    const f = folder({ "data/a.csv": "x,y" });
    for (const [rel, kind] of [
      ["data/a.csv", "file"],
      ["data", "folder"],
    ]) {
      const m = full(t, step);
      assert.throws(
        () => f.trash.put(rel),
        { code: "ENOSPC", message: `${rel} couldn't go to the trash: the disk is full` },
        `${step}, a ${kind}`,
      );
      m.mock.restore();
      assert.equal(f.read("data/a.csv"), "x,y", `${step}, a ${kind}`);
      assert.deepEqual(inTrash(f.root), [], `${step}, a ${kind}: no entry`);
    }
    f.done();
  }
});

test("a restore, a move and an emptying that fail change nothing, and say why in plain words", (t) => {
  const f = folder({ "data/a.csv": "x", "b.jl": "b" });
  const r = f.trash.put("data/a.csv");
  let m = full(t, "renameSync");
  assert.throws(() => f.trash.restore(r.id), { message: "data/a.csv couldn't be restored: the disk is full" });
  m.mock.restore();
  assert.deepEqual(
    f.trash.list().map((x) => x.path),
    ["data/a.csv"],
  );
  m = full(t, "renameSync", "EROFS");
  assert.throws(() => f.trash.move("b.jl", "c.jl"), { message: "b.jl couldn't be moved: the disk is read-only" });
  m.mock.restore();
  assert.equal(f.read("b.jl"), "b");
  if (process.platform !== "win32" && process.getuid?.() !== 0) {
    const held = path.join(f.root, ".julix/trash", r.id, "data");
    fs.chmodSync(held, 0o555); // nothing in it can be removed
    assert.throws(() => f.trash.purge(r.id), { message: "data/a.csv couldn't be deleted: permission is denied" });
    fs.chmodSync(held, 0o755);
  }
  assert.equal(f.trash.restore(r.id).path, "data/a.csv");
  f.done();
});

test("an entry whose trashed.json is empty or unreadable is listed by what it holds, and restores (#455)", () => {
  for (const damaged of ["", "{", '{"kind":"file"}']) {
    const f = folder({ "data/a.csv": "x", "rig/one.jl": "1", "rig/two.jl": "2", "top.jl": "t" });
    const ids = ["data/a.csv", "rig", "top.jl"].map((rel) => f.trash.put(rel).id);
    for (const id of ids) fs.writeFileSync(path.join(f.root, ".julix/trash", id, "trashed.json"), damaged);
    assert.deepEqual(
      f.trash
        .list()
        .map((x) => [x.path, x.kind])
        .sort(),
      [
        ["data/a.csv", "file"],
        ["rig", "folder"],
        ["top.jl", "file"],
      ],
      damaged,
    );
    for (const id of ids) f.trash.restore(id);
    assert.deepEqual([f.read("data/a.csv"), f.read("rig/two.jl"), f.read("top.jl")], ["x", "2", "t"]);
    assert.deepEqual(inTrash(f.root), [], "nothing left of the entries");
    f.done();
  }
});

test("a damaged entry is never read through a link out of the folder", () => {
  const outside = folder({ "secret.txt": "s" });
  const f = folder({ "a.jl": "a" });
  const at = path.join(f.root, ".julix/trash/2026-12-06T10-00-00-000Z-abcdef");
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, "trashed.json"), "");
  fs.symlinkSync(outside.root, path.join(at, "data"));
  assert.deepEqual(
    f.trash.list().map((x) => [x.path, x.kind]),
    [["data", "file"]],
  );
  f.trash.restore("2026-12-06T10-00-00-000Z-abcdef");
  assert.ok(fs.lstatSync(path.join(f.root, "data")).isSymbolicLink(), "the link comes back as the link");
  assert.equal(outside.read("secret.txt"), "s", "what it points to stays where it is");
  f.done();
  outside.done();
});

test("purge: an empty id names no entry and empties nothing; only no id means the whole trash", () => {
  const f = folder({ "a.jl": "a", "b.jl": "b" });
  f.trash.put("a.jl");
  f.trash.put("b.jl");
  assert.deepEqual(
    reason(() => f.trash.purge("")),
    ["trash-gone", "that entry isn't in the trash any more", 410],
  );
  assert.deepEqual(
    reason(() => f.trash.restore("")),
    ["trash-gone", "that entry isn't in the trash any more", 410],
  );
  assert.equal(f.trash.list().length, 2);
  assert.equal(f.trash.purge().length, 2);
  assert.deepEqual(f.trash.list(), []);
  f.done();
});

test("a hub's trash stays out of the hub's history, log and out without being asked; its views go and come back", () => {
  const files = {
    ".paperboat/history/h": "h",
    ".paperboat/log/l": "l",
    ".paperboat/out/o": "o",
    ".paperboat/views/v": "v",
    "a.jl": "a",
  };
  // as Julix opens a hub (no keepOut), and as Malachite does (the same folders named too)
  for (const keepOut of [undefined, [".paperboat/history", ".paperboat/log", ".paperboat/out"]]) {
    const f = folder(files),
      hub = new FolderTrash({ root: f.root, dir: path.join(f.root, ".paperboat/trash"), keepOut });
    const out = /is in a folder the trash stays out of$/;
    for (const rel of [".paperboat/history", ".paperboat/history/h", ".paperboat/log/l", "x/../.paperboat/out/o"]) {
      assert.throws(() => hub.put(rel), out, rel);
      assert.throws(() => hub.move("a.jl", rel), TrashError, rel);
    }
    const { id } = hub.put("a.jl");
    assert.throws(() => hub.restore(id, ".paperboat/log/a.jl"), out);
    hub.restore(hub.put(".paperboat/views/v").id);
    assert.equal(f.read(".paperboat/views/v"), "v");
    assert.equal(f.read(".paperboat/history/h"), "h");
    // a plain folder's trash has nothing of the sort
    f.trash.put(".paperboat/out/o");
    f.done();
  }
});

test("a restore or move that is done answers, also when what is there now can't be read", (t) => {
  if (process.getuid?.() === 0 || process.platform === "win32") return t.skip("a folder can't be made unlistable here");
  const f = folder({ "rig/a.psf": "a", "data/b.csv": "b" });
  const unlistable = (dir: string) => fs.chmodSync(dir, 0o300); // it moves, and can't be listed
  t.after(() => {
    for (const d of ["rig", "moved"]) if (f.has(d)) fs.chmodSync(path.join(f.root, d), 0o755);
    f.done();
  });
  const { id } = f.trash.put("rig");
  unlistable(path.join(f.root, ".julix/trash", id, "rig"));
  const back = f.trash.restore(id);
  assert.deepEqual(back, { path: "rig", expect: undefined }, "no stamp: the next step compares nothing");
  assert.deepEqual(f.trash.list(), []);

  // a move reads it before too: it can't be listed from the moment it has moved
  const rename = fs.renameSync;
  t.mock.method(fs, "renameSync").mock.mockImplementationOnce((from, to) => {
    rename(from, to);
    unlistable(String(to));
  });
  assert.deepEqual(moveChecked(f.root, "data", "moved"), { expect: undefined, changed: false });
  assert.equal(f.has("data"), false);
});
