// A file saved by an app's server (@paperboatlab/ui/write-server): whole or not at all, never over a read-only file,
// its mode kept, and a failure in plain words. On a real folder; a full disk is stood in for.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mock, test } from "node:test";
import { WriteError, checkWritable, writeNew, writeWhole } from "../src/write-server.js";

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
