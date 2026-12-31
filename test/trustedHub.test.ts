// The hubs the user trusts (app-server.js isTrustedHub), read from the list Paperboat and Malachite keep: a hub counts
// only by its id and its real folder together, and a list that can't be read trusts nothing.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { isTrustedHub } from "../src/app-server.js";

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "trust-")));
const folder = (...names: string[]) => {
  const dir = path.join(tmp, ...names);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const hub = folder("furuta-lab");
const home = folder("home");
const env = { PAPERBOAT_HOME: home };
const keep = (text: string) => fs.writeFileSync(path.join(home, "trusted-hubs.json"), text);
const list = (hubs: unknown) => keep(JSON.stringify({ version: 1, hubs, asked: [] }));

test("a hub is trusted when the list has its id and its folder, both", () => {
  list([
    { id: "h_other", path: folder("other"), at: 1 },
    { id: "h_furuta", path: hub, at: 2 },
  ]);
  assert.equal(isTrustedHub("h_furuta", hub, env), true);
  assert.equal(isTrustedHub("h_furuta", `${hub}${path.sep}`, env), true, "a separator at the end");
  assert.equal(isTrustedHub("h_furuta", folder("copy"), env), false, "a copy in another folder");
  assert.equal(isTrustedHub("h_furuta", folder("other"), env), false, "another trusted hub's folder");
  assert.equal(isTrustedHub("h_claimed", hub, env), false, "another id in the same folder");
  assert.equal(isTrustedHub("h_furuta", folder("furuta-lab", "notes"), env), false, "a folder in it");
  for (const none of [undefined, null, ""]) {
    assert.equal(isTrustedHub(none, hub, env), false, "a plain folder has no id");
    assert.equal(isTrustedHub("h_furuta", none, env), false, "no folder is open");
  }
});

test("a link counts as the folder it leads to", () => {
  list([{ id: "h_furuta", path: hub, at: 1 }]);
  const link = path.join(tmp, "link");
  fs.symlinkSync(hub, link);
  assert.equal(isTrustedHub("h_furuta", link, env), true);
  fs.unlinkSync(link);
  fs.symlinkSync(folder("copy"), link);
  assert.equal(isTrustedHub("h_furuta", link, env), false, "once it leads elsewhere");
});

test("the list is read afresh, and one that is missing or damaged trusts nothing", () => {
  list([{ id: "h_furuta", path: hub, at: 1 }]);
  assert.equal(isTrustedHub("h_furuta", hub, env), true);
  list([]);
  assert.equal(isTrustedHub("h_furuta", hub, env), false, "taken off the list");
  for (const text of ["", "{", "null", "[]", "{}", '{"hubs":{}}', '{"hubs":[null,1,"h_furuta",{"id":"h_furuta"}]}']) {
    keep(text);
    assert.equal(isTrustedHub("h_furuta", hub, env), false, text);
  }
  fs.unlinkSync(path.join(home, "trusted-hubs.json"));
  assert.equal(isTrustedHub("h_furuta", hub, env), false, "no list");
  assert.equal(isTrustedHub("h_furuta", path.join(tmp, "gone"), env), false, "no such folder");
});

test("the list is in Paperboat's data folder, wherever the environment puts it", () => {
  const data = folder("xdg", "paperboat"),
    own = folder("user", ".local", "share", "paperboat");
  const text = JSON.stringify({ version: 1, hubs: [{ id: "h_furuta", path: hub }] });
  fs.writeFileSync(path.join(data, "trusted-hubs.json"), text);
  assert.equal(isTrustedHub("h_furuta", hub, { PAPERBOAT_HOME: "", XDG_DATA_HOME: path.dirname(data) }), true);
  assert.equal(isTrustedHub("h_furuta", hub, { HOME: path.join(tmp, "user") }), false);
  fs.writeFileSync(path.join(own, "trusted-hubs.json"), text);
  assert.equal(isTrustedHub("h_furuta", hub, { HOME: path.join(tmp, "user") }), true);
});
