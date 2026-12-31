// What a folder's own hub.toml says (app-server.js hubToml, hubAt; paperboat#751): a hub, no hub, or one that can't be
// read. The third is an error that names the file and why, never "no hub".
import "./ownFolders.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { HubUnreadable, hubAt, hubToml } from "../src/app-server.js";

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "hub-at-")));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const TEXT =
  'id = "h_furuta"\nname = "Furuta \\"Lab\\"" # ours\nschema = 3\n\n[packages]\nrig = { path = "packages/rig" }\n';
const folder = (name: string, toml?: string) => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(path.join(dir, ".paperboat"), { recursive: true });
  if (toml !== undefined) fs.writeFileSync(path.join(dir, ".paperboat", "hub.toml"), toml);
  return dir;
};
const unreadable = (dir: string, why: RegExp, code?: string) => {
  for (const read of [hubToml, hubAt])
    assert.throws(
      () => read(dir),
      (e: unknown) =>
        e instanceof HubUnreadable &&
        e.dir === dir &&
        why.test(e.why) &&
        e.code === code &&
        e.message === `${path.join(dir, ".paperboat", "hub.toml")} can't be read: ${e.why}`,
    );
};

test("a hub: its id, name and folder; the folder's name when it has none", () => {
  const lab = folder("lab", TEXT);
  assert.equal(hubToml(lab), TEXT);
  assert.deepEqual(hubAt(lab), { id: "h_furuta", name: 'Furuta "Lab"', path: lab });
  assert.equal(hubAt(folder("bare", '# mine\nid = "h_bare"\n'))?.name, "bare");
});

test("no hub: no folder, no hub.toml, a file where .paperboat/ would be, a hub.toml with no id of its own", () => {
  const blocked = path.join(tmp, "blocked");
  fs.mkdirSync(blocked);
  fs.writeFileSync(path.join(blocked, ".paperboat"), "a file\n");
  for (const dir of [path.join(tmp, "gone"), folder("plain"), blocked]) {
    assert.equal(hubToml(dir), undefined);
    assert.equal(hubAt(dir), undefined);
  }
  assert.equal(hubAt(folder("docs", 'name = "Docs"\n')), undefined);
  assert.equal(
    hubAt(folder("table", 'name = "Docs"\n[other]\nid = "h_other"\n')),
    undefined,
    "a table's id is not its own",
  );
});

test("unreadable: an empty file, a folder in its place, no access to the file or its folder; readable again, a hub", {
  skip: process.platform === "win32",
}, () => {
  const lab = folder("later", TEXT);
  const file = path.join(lab, ".paperboat", "hub.toml");
  for (const text of ["", " \n\n"]) {
    fs.writeFileSync(file, text);
    unreadable(lab, /^the file is empty$/);
  }
  fs.rmSync(file);
  fs.mkdirSync(file);
  unreadable(lab, /directory/, "EISDIR");
  fs.rmdirSync(file);
  fs.writeFileSync(file, TEXT);
  if (process.getuid?.() !== 0)
    for (const at of [file, path.dirname(file)]) {
      fs.chmodSync(at, 0);
      try {
        unreadable(lab, /^permission denied$/, "EACCES");
      } finally {
        fs.chmodSync(at, 0o755);
      }
    }
  assert.equal(hubAt(lab)?.id, "h_furuta");
});
