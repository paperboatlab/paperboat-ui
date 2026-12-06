// The trash, written once for every app's server (paperboat-ui#205): `<trash>/<id>/<path>` plus `trashed.json`, restore
// where it was (beside a newcomer as "name (restored)"), delete forever, clear old entries, and the disk check that
// undo and redo rely on: a stamp of what an action left behind, compared before anything changes. On a real folder.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { FolderTrash, TrashError, moveChecked, sameStamp, stampOf } from "../src/trash-server.js";

fs.mkdirSync("node_modules/.cache", { recursive: true });
function folder(files: Record<string, string>) {
  const root = fs.mkdtempSync(path.resolve("node_modules/.cache/trash-"));
  for (const [p, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), text); }
  const trash = new FolderTrash({ root, dir: path.join(root, ".julix/trash"), actor: "Julix" });
  return { root, trash, read: (p: string) => fs.readFileSync(path.join(root, p), "utf8"), has: (p: string) => fs.existsSync(path.join(root, p)), done: () => fs.rmSync(root, { recursive: true, force: true }) };
}
const reason = (f: () => unknown) => { try { f(); } catch (e) { assert.ok(e instanceof TrashError); return [e.reason, e.message, e.status]; } return null; };

test("Move to trash: <trash>/<id>/<path> and trashed.json; the list newest first; restore where it was", () => {
  const f = folder({ "data/data.csv": "x,y", "old-fit.jl": "f" });
  const a = f.trash.put("data/data.csv", { now: new Date("2026-12-06T10:00:00Z") });
  const b = f.trash.put("old-fit.jl", { now: new Date("2026-12-06T11:00:00Z") });
  assert.equal(f.has("data/data.csv"), false);
  assert.equal(fs.readFileSync(path.join(f.root, ".julix/trash", a.id, "data/data.csv"), "utf8"), "x,y");
  const meta = JSON.parse(fs.readFileSync(path.join(f.root, ".julix/trash", a.id, "trashed.json"), "utf8"));
  assert.deepEqual(meta, { path: "data/data.csv", kind: "file", time: "2026-12-06T10:00:00.000Z", actor: "Julix" });
  assert.deepEqual(f.trash.list().map((t) => t.path), ["old-fit.jl", "data/data.csv"]);
  assert.notEqual(a.id, b.id);
  // the same moment twice, after the first entry left: still a new id (an undo step holding the first must not reach it)
  const at = new Date("2026-12-06T12:00:00Z");
  fs.writeFileSync(path.join(f.root, "x.jl"), "1");
  const x1 = f.trash.put("x.jl", { now: at }); f.trash.restore(x1.id);
  const x2 = f.trash.put("x.jl", { now: at });
  assert.notEqual(x1.id, x2.id);
  assert.deepEqual(reason(() => f.trash.restore(x1.id))?.[0], "trash-gone");
  f.trash.restore(x2.id); fs.rmSync(path.join(f.root, "x.jl"));
  fs.rmSync(path.join(f.root, "data"), { recursive: true });
  const back = f.trash.restore(a.id);
  assert.equal(back.path, "data/data.csv", "its folder made again");
  assert.equal(f.read("data/data.csv"), "x,y");
  assert.ok(back.expect, "a stamp for the redo");
  assert.deepEqual(f.trash.list().map((t) => t.path), ["old-fit.jl"]);
  f.done();
});

test("restore beside a newcomer that took its name, as \"name (restored)\"", () => {
  const f = folder({ "fit.jl": "old" });
  const { id } = f.trash.put("fit.jl");
  fs.writeFileSync(path.join(f.root, "fit.jl"), "new");
  assert.equal(f.trash.restore(id).path, "fit (restored).jl");
  const again = f.trash.put("fit.jl");
  fs.writeFileSync(path.join(f.root, "fit.jl"), "newer");   // fit.jl and fit (restored).jl both taken
  assert.equal(f.trash.restore(again.id).path, "fit (restored 2).jl");
  f.done();
});

test("a trash entry gone (deleted forever, emptied) is a refusal that says so", () => {
  const f = folder({ "a.jl": "a", "b.jl": "b", "c.jl": "c" });
  const a = f.trash.put("a.jl"); f.trash.put("b.jl"); f.trash.put("c.jl");
  f.trash.purge(a.id);
  assert.deepEqual(reason(() => f.trash.restore(a.id)), ["trash-gone", "a.jl isn't in the trash any more", 410]);
  assert.equal(f.trash.purge().length, 2, "Empty trash");
  assert.deepEqual(f.trash.list(), []);
  assert.deepEqual(reason(() => f.trash.restore("../../etc")), ["trash-gone", "../../etc isn't in the trash any more", 410], "an id is a name, never a path");
  f.done();
});

test("old entries are cleared: older than the keep, by the time they were trashed", () => {
  const f = folder({ "a.jl": "a", "b.jl": "b" });
  f.trash.put("a.jl", { now: new Date("2026-10-01T00:00:00Z") });
  f.trash.put("b.jl", { now: new Date("2026-12-01T00:00:00Z") });
  assert.equal(f.trash.clear(30 * 86400_000, new Date("2026-12-06T00:00:00Z")), 1);
  assert.deepEqual(f.trash.list().map((t) => t.path), ["b.jl"]);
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
  assert.deepEqual(reason(() => f.trash.put("nope.jl")), ["missing", "nope.jl isn't there now", 404]);
  f.done();
});

test("a checked move: a file in the way or a file gone refuses with nothing changed", () => {
  const f = folder({ "models/fit.jl": "f", "src/plots.jl": "p" });
  const r = moveChecked(f.root, "models/fit.jl", "src/fit.jl");
  assert.equal(f.read("src/fit.jl"), "f");
  assert.equal(r.changed, false);
  fs.writeFileSync(path.join(f.root, "models/fit.jl"), "another");
  assert.deepEqual(reason(() => moveChecked(f.root, "src/fit.jl", "models/fit.jl", r.expect)), ["taken", "models/fit.jl is there now", 409]);
  assert.equal(f.read("src/fit.jl"), "f", "nothing changed");
  assert.deepEqual(reason(() => moveChecked(f.root, "gone.jl", "x.jl")), ["missing", "gone.jl isn't there now", 404]);
  assert.deepEqual(reason(() => moveChecked(f.root, "src/plots.jl", "../out.jl")), ["refused", "../out.jl is outside the folder", 403]);
  f.done();
});

test("server code only: no page entry of the kit takes it in (it needs node:fs)", async () => {
  const { build } = await import("esbuild");
  const r = await build({
    stdin: { contents: 'export * from "./src/index.ts"; export * from "./src/files/index.ts"; export * from "./src/editor/index.ts";', resolveDir: path.resolve("."), loader: "ts" },
    bundle: true, format: "esm", platform: "browser", outdir: "out", write: false, metafile: true, jsx: "automatic",
    loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file" }, external: ["react", "react-dom", "@xyflow/react"], logLevel: "silent",
  });
  assert.deepEqual(Object.keys(r.metafile.inputs).filter((i) => i.includes("trash-server")), []);
});

test("plain JavaScript, so an app's server (run without a bundle) loads it from node_modules", async () => {
  const at = path.resolve("node_modules/.cache/nm/node_modules/@paperboatlab/ui/src");
  fs.mkdirSync(at, { recursive: true });
  fs.copyFileSync("src/trash-server.js", path.join(at, "trash-server.js"));
  fs.writeFileSync(path.join(at, "..", "package.json"), JSON.stringify({ name: "@paperboatlab/ui", type: "module" }));
  const mod = await import(pathToFileURL(path.join(at, "trash-server.js")).href);
  assert.deepEqual(Object.keys(mod).sort(), ["FolderTrash", "TrashError", "moveChecked", "sameStamp", "stampOf"]);
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.deepEqual(pkg.exports["./trash-server"], { types: "./src/trash-server.d.ts", default: "./src/trash-server.js" });
});
