// The trash never goes through a link: its folder and an entry are real folders, removing one follows no link, and
// Delete and Restore stay out of `.git` and of the folders kept out. Each case has a folder outside that stays as it was.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { FolderTrash, TrashError, type FolderTrashOptions } from "../src/trash-server.js";

const ID = "2026-01-02T03-04-05-000Z-abcdef";
const LATER = new Date("2027-06-01T00:00:00Z");
const posix = { skip: process.platform === "win32" && "links need a right there" };

/** A root with `.julix/trash`, and a folder outside it that holds `diary.md` and an old folder `thesis/`. */
function place(opts: Partial<FolderTrashOptions> = {}) {
  fs.mkdirSync("node_modules/.cache", { recursive: true });
  const base = fs.mkdtempSync(path.resolve("node_modules/.cache/trash-links-")),
    root = path.join(base, "root"),
    out = path.join(base, "outside");
  fs.mkdirSync(path.join(out, "thesis"), { recursive: true });
  fs.writeFileSync(path.join(out, "diary.md"), "private");
  fs.writeFileSync(path.join(out, "thesis", "ch1.md"), "years");
  const then = new Date("2025-01-01T00:00:00Z");
  fs.utimesSync(path.join(out, "thesis"), then, then);
  fs.mkdirSync(root);
  const dir = path.join(root, ".julix/trash");
  const write = (rel: string, text: string, mode?: number) => {
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
    fs.writeFileSync(path.join(base, rel), text, { mode });
  };
  /** An entry as a folder that came from elsewhere may hold one: `held` is what it restores, `p` where it says. */
  const entry = (p: string, held = "planted", id = ID) => {
    write(`root/.julix/trash/${id}/held`, held);
    write(
      `root/.julix/trash/${id}/trashed.json`,
      JSON.stringify({ path: p, stored: "held", kind: "file", time: "2026-01-02T03:04:05Z", actor: "" }),
    );
  };
  return {
    base,
    root,
    out,
    dir,
    write,
    entry,
    trash: new FolderTrash({ root, dir, ...opts }),
    /** Every file and link outside, with what it holds. */
    outside: () => tree(out),
    done: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}
function tree(dir: string, under = ""): string[] {
  return fs
    .readdirSync(path.join(dir, under), { withFileTypes: true })
    .flatMap((d) => {
      const rel = under ? `${under}/${d.name}` : d.name,
        abs = path.join(dir, rel);
      if (d.isDirectory()) return [`${rel}/`, ...tree(dir, rel)];
      return [`${rel}: ${d.isSymbolicLink() ? `-> ${fs.readlinkSync(abs)}` : fs.readFileSync(abs, "utf8")}`];
    })
    .sort();
}
const refused = (f: () => unknown, message: RegExp, what?: string) =>
  assert.throws(f, (e) => e instanceof TrashError && e.reason === "refused" && message.test(e.message), what);

// first in this file: Node's own recursive removal takes `fs.readdirSync` as it is at its first use
test("a link that takes a folder's place while an entry is removed is never followed", posix, (t: TestContext) => {
  const readdir = fs.readdirSync;
  let at = "",
    swap = () => {};
  t.mock.method(fs, "readdirSync", ((...a: Parameters<typeof readdir>) => {
    // the moment the folder at `at` is read, whether by its path or through a handle held on it
    if (at && fs.realpathSync(a[0]) === at) {
      at = "";
      swap();
    }
    return readdir(...a);
  }) as typeof readdir);
  // a folder inside the entry gives way, then the trash folder itself while the entry is read
  for (const which of ["a folder in the entry", "the trash folder"]) {
    const p = place();
    p.write("root/data/sub/a.txt", "a");
    const { id } = p.trash.put("data"),
      entry = path.join(p.dir, id),
      sub = path.join(entry, "data", "sub");
    // what a followed link would reach: the same names, outside
    p.write(`outside/${id}/data/sub/theirs`, "t");
    const before = p.outside(),
      [taken, stand] = which === "the trash folder" ? [p.dir, p.out] : [sub, p.out];
    at = which === "the trash folder" ? entry : sub;
    swap = () => {
      fs.renameSync(taken, path.join(p.base, "moved"));
      fs.symlinkSync(stand, taken);
    };
    let failed: unknown;
    try {
      p.trash.purge(id);
    } catch (e) {
      failed = e;
    }
    assert.deepEqual([p.outside(), failed], [before, undefined], which);
    if (fs.existsSync("/proc/self/fd")) assert.equal(at, "", "the link did take its place");
    p.done();
  }
});

test("an entry that holds a link is removed, and what the link points to stays", posix, () => {
  const p = place();
  p.write("root/data/a.txt", "a");
  fs.symlinkSync(p.out, path.join(p.root, "data", "to-out"));
  const before = p.outside(),
    { id } = p.trash.put("data");
  p.trash.purge(id);
  assert.deepEqual([p.trash.list(), fs.existsSync(path.join(p.dir, id)), p.outside()], [[], false, before]);
  p.done();
});

for (const [what, at] of [
  ["the trash folder", ".julix/trash"],
  ["a folder on the way to it", ".julix"],
])
  test(`${what} is a link: nothing is read, moved, deleted or written through it`, posix, () => {
    const p = place(),
      link = path.join(p.root, at);
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(p.out, link);
    // what the trash would find through the link: an entry, older than any keep
    const there = at === ".julix" ? "outside/trash" : "outside";
    p.write(`${there}/${ID}/held`, "theirs");
    p.write(`${there}/${ID}/trashed.json`, '{"path":"a.txt","stored":"held","time":"2025-01-01T00:00:00Z"}');
    p.write("root/b.txt", "mine");
    const before = p.outside();
    assert.deepEqual(p.trash.list(), []);
    refused(() => p.trash.put("b.txt"), new RegExp(`^b.txt couldn't go to the trash: ${at} is a link, not a folder$`));
    assert.throws(() => p.trash.restore(ID), /isn't in the trash/);
    assert.throws(() => p.trash.purge(ID), /isn't in the trash/);
    assert.deepEqual(p.trash.purge(), []);
    assert.equal(p.trash.clear(0, LATER), 0);
    assert.deepEqual(p.outside(), before);
    assert.equal(fs.readFileSync(path.join(p.root, "b.txt"), "utf8"), "mine");
    p.done();
  });

test("an entry that is a link is no entry: not listed, restored, cleared or purged", posix, () => {
  const p = place();
  p.write(`outside/theirs/trashed.json`, '{"path":"a.txt","stored":"held","time":"2025-01-01T00:00:00Z"}');
  p.write(`outside/theirs/held`, "theirs");
  fs.mkdirSync(p.dir, { recursive: true });
  fs.symlinkSync(path.join(p.out, "theirs"), path.join(p.dir, ID));
  fs.symlinkSync(path.join(p.out, "thesis"), path.join(p.dir, "older"));
  const before = p.outside();
  assert.deepEqual(p.trash.list(), []);
  for (const id of [ID, "older"]) {
    assert.throws(() => p.trash.restore(id), /isn't in the trash/);
    assert.throws(() => p.trash.purge(id), /isn't in the trash/);
  }
  assert.deepEqual(p.trash.purge(), []);
  assert.equal(p.trash.clear(0, LATER), 0);
  assert.deepEqual([p.outside(), fs.existsSync(path.join(p.root, "a.txt"))], [before, false]);
  p.done();
});

test("a trashed.json that is a link is not read: the entry is listed by what it holds", posix, () => {
  const p = place();
  p.write("outside/note.json", '{"path":"elsewhere.txt","time":"2025-01-01T00:00:00Z"}');
  p.write(`root/.julix/trash/${ID}/a.txt`, "a");
  fs.symlinkSync(path.join(p.out, "note.json"), path.join(p.dir, ID, "trashed.json"));
  const before = p.outside();
  assert.deepEqual(
    p.trash.list().map((t) => t.path),
    ["a.txt"],
  );
  p.trash.purge(ID);
  assert.deepEqual(p.outside(), before);
  p.done();
});

test(
  "a trash kept outside the root works, also through a data folder that is a link; the folder itself may not be",
  posix,
  () => {
    const p = place(),
      data = path.join(p.base, "data");
    fs.mkdirSync(path.join(p.base, "disk"));
    fs.symlinkSync(path.join(p.base, "disk"), data);
    const trash = new FolderTrash({ root: p.root, dir: path.join(data, "app/trash") });
    p.write("root/a.txt", "a");
    const { id } = trash.put("a.txt");
    assert.deepEqual(
      trash.list().map((t) => t.path),
      ["a.txt"],
    );
    trash.restore(id);
    trash.purge(trash.put("a.txt").id);
    assert.deepEqual(trash.list(), []);
    const linked = new FolderTrash({ root: p.root, dir: path.join(p.base, "linked") });
    fs.symlinkSync(p.out, path.join(p.base, "linked"));
    p.write("root/b.txt", "b");
    const before = p.outside();
    assert.deepEqual([linked.list(), linked.clear(0, LATER)], [[], 0]);
    refused(() => linked.put("b.txt"), /linked is a link, not a folder$/);
    assert.deepEqual(p.outside(), before);
    p.done();
  },
);

/** Paths Windows or macOS read as one in Git's own folder. */
const GIT = [
  ".git/hooks/pre-commit",
  ".GIT/config",
  "git~1/config",
  ".git./config",
  ".git /config",
  ".git::$INDEX_ALLOCATION/config",
  ".g\u200cit/config",
  "a/.git/config",
  "a/../.git/config",
  "a\\.git\\config",
];

test("Restore stays out of .git, however it is spelt, and through a link to it", () => {
  for (const to of [...GIT, ...(process.platform === "win32" ? [] : ["alias/config"])]) {
    const p = place();
    fs.mkdirSync(path.join(p.root, ".git"));
    if (to.startsWith("alias")) fs.symlinkSync(".git", path.join(p.root, "alias"));
    p.entry(to);
    const before = tree(p.root);
    refused(() => p.trash.restore(ID), /is in Git's own folder/, to);
    p.entry("plain.txt", "planted", "2026-01-02T03-04-05-000Z-bbbbbb");
    refused(() => p.trash.restore("2026-01-02T03-04-05-000Z-bbbbbb", to), /is in Git's own folder/, `${to}, asked`);
    fs.rmSync(path.join(p.dir, "2026-01-02T03-04-05-000Z-bbbbbb"), { recursive: true });
    assert.deepEqual(tree(p.root), before, to);
    p.done();
  }
});

test("Delete stays out of .git too: what could not be restored doesn't go", () => {
  const p = place();
  p.write("root/a/.git/config", "[core]");
  for (const rel of ["a/.git", "a/.git/config", "b/../a/.git/config"])
    refused(() => p.trash.put(rel), /is in Git's own folder/, rel);
  // a folder that holds a repository is the user's own: it goes and comes back whole
  p.trash.restore(p.trash.put("a").id);
  assert.equal(fs.readFileSync(path.join(p.root, "a/.git/config"), "utf8"), "[core]");
  p.done();
});

test("Delete, Restore and a move stay out of what keepOut names, after the path is put in its plain form", () => {
  const p = place({ keepOut: [".app"] });
  p.write("root/.app/settings", "s");
  p.write("root/a.txt", "a");
  for (const to of [".app/pid", "x/../.app/pid"]) {
    p.entry(to);
    refused(() => p.trash.restore(ID), /is in a folder the trash stays out of$/, to);
  }
  for (const rel of [".app", ".app/settings", "x/../.app/settings"])
    refused(() => p.trash.put(rel), /is in a folder the trash stays out of$/, rel);
  assert.throws(() => p.trash.move("a.txt", "x/../.app/a.txt"), TrashError);
  assert.deepEqual(tree(path.join(p.root, ".app")), ["settings: s"]);
  p.done();
});

test(
  "a file comes back with the mode it had: a script of the user's stays one, and no other becomes one",
  posix,
  () => {
    const p = place();
    p.write("root/run.sh", "#!/bin/sh\n", 0o755);
    p.write("root/a.txt", "a", 0o644);
    for (const rel of ["run.sh", "a.txt"]) p.trash.restore(p.trash.put(rel).id);
    assert.ok(fs.statSync(path.join(p.root, "run.sh")).mode & 0o100);
    assert.equal(fs.statSync(path.join(p.root, "a.txt")).mode & 0o111, 0);
    p.done();
  },
);
