// A file saved by an app's server (@paperboatlab/ui/write-server): whole or not at all, never over a read-only file,
// its mode kept, and a failure in plain words. On a real folder; a full disk is stood in for.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mock, test } from "node:test";
import { WriteError, checkWithin, checkWritable, removeWithin, writeNew, writeWhole } from "../src/write-server.js";

const inFolder = (run: (dir: string, at: (name: string) => string) => void) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-write-"));
  try {
    run(dir, (name) => path.join(dir, name));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
const mode = (file: string) => fs.statSync(file).mode & 0o7777;
const posix = process.platform !== "win32";
const refused = (fn: () => void, message: string, reason: string, status: number) =>
  assert.throws(fn, (e) => {
    assert.ok(e instanceof WriteError, String(e));
    assert.deepEqual([e.message, e.reason, e.status], [message, reason, status]);
    return true;
  });
/** `run` on a disk that takes some bytes and then no more. */
const onAFullDisk = (run: () => void) => {
  const write = fs.writeFileSync;
  const full = mock.method(fs, "writeFileSync", (to: fs.PathOrFileDescriptor, _data: unknown, o?: object) => {
    write(to, "half", o as fs.WriteFileOptions);
    throw Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC", syscall: "write" });
  });
  try {
    run();
  } finally {
    full.mock.restore();
  }
};

test("writeWhole saves a file and its folders, and replaces it", () => {
  inFolder((dir, at) => {
    writeWhole(at("a/b/c.jl"), "one");
    writeWhole(at("a/b/c.jl"), new TextEncoder().encode("two"));
    assert.equal(fs.readFileSync(at("a/b/c.jl"), "utf8"), "two");
    assert.deepEqual(fs.readdirSync(path.join(dir, "a/b")), ["c.jl"]);
  });
});

test("a read-only file is refused and stays as it was", () => {
  inFolder((dir, at) => {
    fs.writeFileSync(at("a.jl"), "kept");
    fs.chmodSync(at("a.jl"), 0o444);
    refused(() => writeWhole(at("a.jl"), "new"), "a.jl is read-only", "read-only", 403);
    refused(() => void checkWritable(at("a.jl")), "a.jl is read-only", "read-only", 403);
    assert.equal(fs.readFileSync(at("a.jl"), "utf8"), "kept");
    if (posix) assert.equal(mode(at("a.jl")), 0o444);
    assert.deepEqual(fs.readdirSync(dir), ["a.jl"]);
    assert.equal(checkWritable(at("none.jl")), undefined);
  });
});

test("a file replaced keeps its mode; a mode asked for wins", { skip: !posix && "no modes" }, () => {
  inFolder((_dir, at) => {
    for (const kept of [0o755, 0o600, 0o664]) {
      fs.writeFileSync(at("run.sh"), "a");
      fs.chmodSync(at("run.sh"), kept);
      writeWhole(at("run.sh"), "b");
      assert.equal(mode(at("run.sh")), kept);
    }
    writeWhole(at("run.sh"), "c", { mode: 0o777 });
    assert.equal(mode(at("run.sh")) & 0o100, 0o100);
  });
});

test("a full disk leaves the file as it was and nothing beside it, and says so without the temporary name", () => {
  inFolder((dir, at) => {
    fs.writeFileSync(at("a.jl"), "kept");
    onAFullDisk(() => {
      refused(() => writeWhole(at("a.jl"), "new"), "a.jl couldn't be saved: the disk is full", "disk-full", 507);
      refused(() => writeNew(at("b.jl"), "new"), "b.jl couldn't be saved: the disk is full", "disk-full", 507);
    });
    assert.equal(fs.readFileSync(at("a.jl"), "utf8"), "kept");
    assert.deepEqual(fs.readdirSync(dir), ["a.jl"]);
  });
});

test("a folder that takes no change is refused in plain words", {
  skip: (!posix && "no modes") || (process.getuid?.() === 0 && "root writes anywhere"),
}, () => {
  inFolder((dir, at) => {
    fs.writeFileSync(at("a.jl"), "kept");
    fs.chmodSync(dir, 0o555);
    try {
      refused(
        () => writeWhole(at("a.jl"), "new"),
        "a.jl couldn't be saved: permission is denied",
        "no-permission",
        403,
      );
      refused(() => writeNew(at("b.jl"), "new"), "b.jl couldn't be saved: permission is denied", "no-permission", 403);
    } finally {
      fs.chmodSync(dir, 0o755);
    }
    assert.deepEqual(fs.readdirSync(dir), ["a.jl"]);
  });
});

test("writeNew never touches a file that is there", () => {
  inFolder((_dir, at) => {
    writeNew(at("sub/a.jl"), "one");
    assert.throws(
      () => writeNew(at("sub/a.jl"), "two"),
      (e) => e instanceof WriteError && e.code === "EEXIST",
    );
    assert.equal(fs.readFileSync(at("sub/a.jl"), "utf8"), "one");
  });
});

test("what a check throws stops the save and arrives as it is", () => {
  inFolder((dir, at) => {
    fs.writeFileSync(at("a.jl"), "kept");
    const changed = new Error("changed on disk");
    assert.throws(
      () =>
        writeWhole(at("a.jl"), "new", {
          check: () => {
            throw changed;
          },
        }),
      (e) => e === changed,
    );
    assert.equal(fs.readFileSync(at("a.jl"), "utf8"), "kept");
    assert.deepEqual(fs.readdirSync(dir), ["a.jl"]);
  });
});

test("a link at the temporary name or in the file's place is never written through", { skip: !posix }, () => {
  inFolder((_dir, at) => {
    fs.writeFileSync(at("other"), "other");
    fs.symlinkSync(at("other"), at(`a.jl.${process.pid}.tmp`));
    writeWhole(at("a.jl"), "new");
    fs.symlinkSync(at("other"), at("link.jl"));
    writeWhole(at("link.jl"), "new");
    assert.equal(fs.readFileSync(at("other"), "utf8"), "other");
    assert.ok(!fs.lstatSync(at("link.jl")).isSymbolicLink());
  });
});

const linked = { skip: !posix && "a link takes a right Windows doesn't give" };

test("by default a link in the file's place is replaced, and what it pointed to stays", linked, () => {
  inFolder((_dir, at) => {
    fs.writeFileSync(at("b.jl"), "kept");
    fs.symlinkSync("b.jl", at("a.jl"));
    writeWhole(at("a.jl"), "new");
    assert.equal(fs.lstatSync(at("a.jl")).isSymbolicLink(), false);
    assert.equal(fs.readFileSync(at("b.jl"), "utf8"), "kept");
  });
});

test("followLink saves the file a link points to, the link and the file's mode kept", linked, () => {
  inFolder((dir, at) => {
    fs.mkdirSync(at("real"));
    fs.writeFileSync(at("real/b.jl"), "old");
    fs.chmodSync(at("real/b.jl"), 0o750);
    fs.symlinkSync("real/b.jl", at("first.jl"));
    fs.symlinkSync("first.jl", at("a.jl")); // a link to a link
    writeWhole(at("a.jl"), "new", { followLink: true, within: dir });
    assert.equal(fs.readlinkSync(at("a.jl")), "first.jl");
    assert.equal(fs.readlinkSync(at("first.jl")), "real/b.jl");
    assert.equal(fs.readFileSync(at("real/b.jl"), "utf8"), "new");
    assert.equal(mode(at("real/b.jl")), 0o750);
    assert.deepEqual(fs.readdirSync(at("real")), ["b.jl"]);
    // a file that is no link is saved as ever, there or not
    writeWhole(at("c.jl"), "c", { followLink: true, within: dir });
    writeWhole(at("c.jl"), "c2", { followLink: true, within: dir });
    assert.equal(fs.readFileSync(at("c.jl"), "utf8"), "c2");
  });
});

test("followLink refuses a link whose file is read-only, or to no file, and leaves both", linked, () => {
  inFolder((dir, at) => {
    fs.writeFileSync(at("b.jl"), "kept");
    fs.chmodSync(at("b.jl"), 0o444);
    fs.symlinkSync("b.jl", at("a.jl"));
    fs.symlinkSync("none.jl", at("gone.jl"));
    fs.symlinkSync("loop.jl", at("loop.jl"));
    fs.mkdirSync(at("d"));
    fs.symlinkSync("d", at("folder.jl"));
    const save = (name: string) => () => writeWhole(at(name), "new", { followLink: true });
    refused(save("a.jl"), "a.jl is read-only", "read-only", 403);
    refused(save("gone.jl"), "gone.jl is a link to a file that isn't there", "link", 403);
    refused(save("loop.jl"), "loop.jl is a link to a file that isn't there", "link", 403);
    refused(save("folder.jl"), "folder.jl is a link to something that isn't a file", "link", 403);
    assert.equal(fs.readFileSync(at("b.jl"), "utf8"), "kept");
    assert.equal(mode(at("b.jl")), 0o444);
    assert.equal(fs.readlinkSync(at("a.jl")), "b.jl");
    assert.equal(fs.readlinkSync(at("gone.jl")), "none.jl");
    assert.deepEqual(fs.readdirSync(dir).sort(), ["a.jl", "b.jl", "d", "folder.jl", "gone.jl", "loop.jl"]);
  });
});

test("followLink within a folder refuses a link that leads out, also one changed while saving", linked, () => {
  inFolder((_dir, at) => {
    const out = at("out"),
      ws = at("ws");
    fs.mkdirSync(out);
    fs.mkdirSync(ws);
    fs.writeFileSync(path.join(out, "o.jl"), "outside");
    fs.writeFileSync(path.join(ws, "b.jl"), "b");
    fs.writeFileSync(path.join(ws, "c.jl"), "c");
    const link = path.join(ws, "a.jl");
    const point = (to: string) => {
      fs.rmSync(link, { force: true });
      fs.symlinkSync(to, link);
    };
    const whole = () => [
      fs.readFileSync(path.join(out, "o.jl"), "utf8"),
      fs.readFileSync(path.join(ws, "b.jl"), "utf8"),
      fs.readFileSync(path.join(ws, "c.jl"), "utf8"),
      fs.readdirSync(out),
      fs.readdirSync(ws).sort(),
    ];
    const save = (check?: () => void) => () => writeWhole(link, "new", { followLink: true, within: ws, check });
    point("../out/o.jl");
    refused(save(), "a.jl is a link that leads out of the folder", "link", 403);
    // pointed out, or elsewhere inside, after the file to write was found
    for (const [to, message] of [
      ["../out/o.jl", "a.jl is a link that leads out of the folder"],
      ["c.jl", "a.jl changed while it was being saved"],
    ]) {
      point("b.jl");
      refused(
        save(() => point(to)),
        message,
        "link",
        403,
      );
    }
    // a file that became a link while saving
    fs.rmSync(link);
    fs.writeFileSync(link, "a");
    refused(
      save(() => point("../out/o.jl")),
      "a.jl is a link that leads out of the folder",
      "link",
      403,
    );
    assert.deepEqual(whole(), ["outside", "b", "c", ["o.jl"], ["a.jl", "b.jl", "c.jl"]]);
  });
});

/** A folder `ws` and one outside it, `out`, with `out/b.jl` and `out/sub/c.jl`; `ws/lin` leads to `out`. */
const twoFolders = (run: (ws: string, out: string, outside: () => string[]) => void) => {
  inFolder((_dir, at) => {
    const ws = at("ws"),
      out = at("out");
    fs.mkdirSync(path.join(out, "sub"), { recursive: true });
    fs.mkdirSync(ws);
    fs.writeFileSync(path.join(out, "b.jl"), "b");
    fs.writeFileSync(path.join(out, "sub", "c.jl"), "c");
    fs.symlinkSync(out, path.join(ws, "lin"));
    run(ws, out, () =>
      fs
        .readdirSync(out, { recursive: true, encoding: "utf8" })
        .sort()
        .map((n) =>
          fs.statSync(path.join(out, n)).isFile() ? `${n}: ${fs.readFileSync(path.join(out, n), "utf8")}` : n,
        ),
    );
  });
};
const AS_IT_WAS = ["b.jl: b", "sub", "sub/c.jl: c"];

test("within: a save stays in the folder", linked, () => {
  twoFolders((ws, _out, outside) => {
    const at = (rel: string) => path.join(ws, rel);
    for (const rel of ["lin/b.jl", "lin/new.jl", "lin/sub/c.jl", "lin/made/d.jl"]) {
      const said = `${rel} is outside the folder`;
      refused(() => writeWhole(at(rel), "new", { within: ws }), said, "link", 403);
      refused(() => writeWhole(at(rel), "new", { within: ws, followLink: true }), said, "link", 403);
      refused(() => writeNew(at(rel), "new", { within: ws }), said, "link", 403);
    }
    assert.deepEqual(outside(), AS_IT_WAS);
    // a way that leads nowhere can't be told to stay
    fs.symlinkSync("../none", at("gone"));
    refused(() => writeWhole(at("gone/a.jl"), "new", { within: ws }), "gone/a.jl is outside the folder", "link", 403);
    refused(() => writeNew(at("gone/a.jl"), "new", { within: ws }), "gone/a.jl is outside the folder", "link", 403);
    // one that stays in the folder works as ever
    fs.mkdirSync(at("real"));
    fs.symlinkSync("real", at("in"));
    writeWhole(at("in/a.jl"), "a", { within: ws });
    writeNew(at("in/deep/n.jl"), "n", { within: ws });
    assert.equal(fs.readFileSync(at("real/a.jl"), "utf8"), "a");
    assert.equal(fs.readFileSync(at("real/deep/n.jl"), "utf8"), "n");
  });
});

test("within: a save stays in the folder while it is written", linked, () => {
  for (const followLink of [false, true])
    twoFolders((ws, out, outside) => {
      const sub = path.join(ws, "d");
      fs.mkdirSync(sub);
      const swap = () => {
        fs.renameSync(sub, path.join(ws, "moved"));
        fs.symlinkSync(out, sub);
      };
      refused(
        () => writeWhole(path.join(sub, "b.jl"), "new", { within: ws, followLink, check: swap }),
        "d/b.jl is outside the folder",
        "link",
        403,
      );
      assert.deepEqual(outside(), AS_IT_WAS);
    });
});

test("checkWithin: what is renamed or deleted is in the folder", linked, () => {
  twoFolders((ws, out) => {
    const at = (rel: string) => path.join(ws, rel);
    for (const rel of ["lin/b.jl", "lin/sub", "lin/sub/c.jl", "lin/none"])
      refused(() => checkWithin(ws, at(rel)), `${rel} is outside the folder`, "link", 403);
    refused(
      () => checkWithin(ws, path.join(out, "b.jl")),
      `${path.join(out, "b.jl")} is outside the folder`,
      "link",
      403,
    );
    for (const rel of ["lin", "a.jl", "none/yet/a.jl"]) checkWithin(ws, at(rel)); // `lin` itself is the folder's own
  });
});

test("removeWithin: removes what is in the folder, and only that", linked, () => {
  twoFolders((ws, out, outside) => {
    const at = (rel: string) => path.join(ws, rel);
    refused(() => removeWithin(ws, at("lin/sub")), "lin/sub is outside the folder", "link", 403);
    refused(() => removeWithin(ws, at("lin/b.jl")), "lin/b.jl is outside the folder", "link", 403);
    refused(() => removeWithin(ws, ws), `${ws} is the folder itself`, "failed", 500);
    fs.mkdirSync(at("d/e"), { recursive: true });
    fs.writeFileSync(at("d/e/f.jl"), "f");
    fs.symlinkSync(out, at("d/e/to-out"));
    removeWithin(ws, at("d")); // a link in it goes as the link
    removeWithin(ws, at("lin")); // and one in its place
    removeWithin(ws, at("none/a.jl"));
    assert.deepEqual(fs.readdirSync(ws), []);
    assert.deepEqual(outside(), AS_IT_WAS);
  });
});
