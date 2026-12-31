// A file saved by an app's server (@paperboatlab/ui/write-server): whole or not at all, never over a read-only file,
// its mode kept, and a failure in plain words. On a real folder; a full disk is stood in for.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { mock, test } from "node:test";
import { Worker } from "node:worker_threads";
import {
  WriteError,
  checkWithin,
  checkWritable,
  openWithin,
  readWithin,
  removeWithin,
  writeNew,
  writeNewFrom,
  writeWhole,
} from "../src/write-server.js";

const inFolder = (run: (dir: string, at: (name: string) => string) => void) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-write-"));
  try {
    run(dir, (name) => path.join(dir, name));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
const inFolderAsync = async (run: (dir: string, at: (name: string) => string) => Promise<void>) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-write-"));
  try {
    await run(dir, (name) => path.join(dir, name));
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

test("the mode kept is all of it under any umask, and goes to the file that was made", {
  skip: !posix && "no modes",
}, () => {
  inFolder((dir, at) => {
    fs.writeFileSync(at("run.sh"), "a");
    fs.chmodSync(at("run.sh"), 0o775);
    const umask = process.umask(0o077);
    try {
      writeWhole(at("run.sh"), "b");
    } finally {
      process.umask(umask);
    }
    assert.equal(mode(at("run.sh")), 0o775);
    // a link put at the temporary name while it is written: what it points to keeps its mode
    fs.writeFileSync(at("other"), "other");
    fs.chmodSync(at("other"), 0o600);
    const write = fs.writeFileSync;
    const swapped = mock.method(fs, "writeFileSync", (to: fs.PathOrFileDescriptor, data: string) => {
      write(to, data);
      const tmp = at(fs.readdirSync(dir).find((n) => n.endsWith(".tmp"))!);
      fs.unlinkSync(tmp);
      fs.symlinkSync(at("other"), tmp);
    });
    try {
      writeWhole(at("run.sh"), "c");
    } finally {
      swapped.mock.restore();
    }
    assert.equal(mode(at("other")), 0o600);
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

/** A body in pieces, `between` run before the last one. */
async function* body(pieces: string[], between?: () => void) {
  for (const [i, p] of pieces.entries()) {
    if (i === pieces.length - 1) between?.();
    yield Buffer.from(p);
  }
}
const taken = (e: unknown) => e instanceof WriteError && e.code === "EEXIST";

test("writeNewFrom saves a stream whole, its folders made, and leaves one that is there alone", async () => {
  await inFolderAsync(async (dir, at) => {
    await writeNewFrom(at("sub/a.stl"), body(["one ", "two"]), { within: dir });
    assert.equal(fs.readFileSync(at("sub/a.stl"), "utf8"), "one two");
    let read = false;
    await assert.rejects(
      writeNewFrom(
        at("sub/a.stl"),
        (async function* () {
          read = true;
          yield Buffer.from("other");
        })(),
      ),
      taken,
    );
    assert.equal(read, false, "said before a byte is read");
    assert.equal(fs.readFileSync(at("sub/a.stl"), "utf8"), "one two");
    assert.deepEqual(fs.readdirSync(at("sub")), ["a.stl"]);
  });
});

test("writeNewFrom never writes over a file made while its bytes came, with hard links or without", async () => {
  for (const links of [true, false])
    await inFolderAsync(async (dir, at) => {
      const none = links
        ? undefined
        : mock.method(fs, "linkSync", () => {
            throw Object.assign(new Error("EPERM: operation not permitted, link"), { code: "EPERM", syscall: "link" });
          });
      try {
        await assert.rejects(
          writeNewFrom(
            at("a.stl"),
            body(["new ", "bytes"], () => fs.writeFileSync(at("a.stl"), "theirs")),
          ),
          taken,
        );
        assert.equal(fs.readFileSync(at("a.stl"), "utf8"), "theirs");
        await writeNewFrom(at("b.stl"), body(["new ", "bytes"]));
        assert.equal(fs.readFileSync(at("b.stl"), "utf8"), "new bytes");
        assert.deepEqual(fs.readdirSync(dir).sort(), ["a.stl", "b.stl"]);
      } finally {
        none?.mock.restore();
      }
    });
});

test("writeNewFrom refuses more than the limit, read to its end, and leaves nothing", async () => {
  await inFolderAsync(async (dir, at) => {
    let end = false;
    await assert.rejects(
      writeNewFrom(
        at("big.bin"),
        (async function* () {
          for (let i = 0; i < 5; i++) yield Buffer.alloc(4);
          end = true;
        })(),
        { limit: 10 },
      ),
      (e) => e instanceof WriteError && e.reason === "too-large" && e.status === 413,
    );
    assert.ok(end);
    assert.deepEqual(fs.readdirSync(dir), []);
    await writeNewFrom(at("fits.bin"), body(["12345", "67890"]), { limit: 10 });
    assert.deepEqual(fs.readdirSync(dir), ["fits.bin"]);
  });
});

test("writeNewFrom leaves nothing of a request cut off half way", async () => {
  await inFolderAsync(async (dir, at) => {
    let done: (e: unknown) => void;
    const ended = new Promise<unknown>((r) => {
      done = r;
    });
    const server = http.createServer((q) => {
      writeNewFrom(at("cut.stl"), q).then(() => done(undefined), done);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const q = http.request({
      port: (server.address() as AddressInfo).port,
      host: "127.0.0.1",
      method: "POST",
      headers: { "content-length": 1000 },
    });
    q.on("error", () => {});
    q.write("half of it", () => setTimeout(() => q.destroy(), 100));
    assert.ok(await ended, "it fails");
    assert.deepEqual(fs.readdirSync(dir), []);
    server.closeAllConnections();
    server.close();
  });
});

test("writeNewFrom stays in its folder, and never writes through a link", { skip: !posix && "links" }, async () => {
  await inFolderAsync(async (_dir, at) => {
    fs.mkdirSync(at("in"));
    fs.mkdirSync(at("out"));
    fs.symlinkSync(at("out"), at("in/away"));
    fs.symlinkSync(at("out/target"), at("in/dangling"));
    await assert.rejects(
      writeNewFrom(at("in/away/a"), body(["x"]), { within: at("in") }),
      (e) => e instanceof WriteError && e.reason === "link",
    );
    await assert.rejects(writeNewFrom(at("in/dangling"), body(["x"]), { within: at("in") }), taken);
    assert.deepEqual(fs.readdirSync(at("out")), []);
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

test("each save has a temporary name of its own", () => {
  inFolder((_dir, at) => {
    const names: string[] = [];
    const rename = fs.renameSync;
    const seen = mock.method(fs, "renameSync", (from: string, to: string) => {
      names.push(path.basename(from));
      rename(from, to);
    });
    try {
      writeWhole(at("a.jl"), "one");
      writeWhole(at("a.jl"), "two");
    } finally {
      seen.mock.restore();
    }
    for (const name of names) assert.match(name, /^a\.jl\.[0-9a-f]{16}\.tmp$/);
    assert.equal(new Set(names).size, 2);
  });
});

test("a temporary name that is taken already stops the save, and what is there stays", { skip: !posix }, () => {
  inFolder((dir, at) => {
    fs.writeFileSync(at("a.jl"), "kept");
    fs.writeFileSync(at("other"), "other");
    const taken = `a.jl.${"00".repeat(8)}.tmp`;
    const same = mock.method(crypto, "randomBytes", (n: number) => Buffer.alloc(n));
    const stops = () =>
      refused(() => writeWhole(at("a.jl"), "new"), "a.jl couldn't be saved: file already exists", "failed", 500);
    try {
      fs.writeFileSync(at(taken), "another's");
      stops();
      assert.equal(fs.readFileSync(at(taken), "utf8"), "another's");
      fs.rmSync(at(taken));
      fs.symlinkSync(at("other"), at(taken));
      stops();
      assert.ok(fs.lstatSync(at(taken)).isSymbolicLink());
    } finally {
      same.mock.restore();
    }
    assert.equal(fs.readFileSync(at("a.jl"), "utf8"), "kept");
    assert.equal(fs.readFileSync(at("other"), "utf8"), "other");
    assert.deepEqual(fs.readdirSync(dir).sort(), ["a.jl", taken, "other"]);
  });
});

test("a link in the file's place is never written through", { skip: !posix }, () => {
  inFolder((_dir, at) => {
    fs.writeFileSync(at("other"), "other");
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

/** Runs `run` as on a system that doesn't say where an open file is (macOS). */
const untold = (run: () => void) => {
  const ask = fs.readlinkSync;
  const silent = mock.method(fs, "readlinkSync", (p: fs.PathLike) => {
    if (String(p).startsWith("/proc/")) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    return ask(p);
  });
  try {
    run();
  } finally {
    silent.mock.restore();
  }
};
const eachWay = (run: () => void) => {
  run();
  untold(run);
};
/** Runs `call` while `at` is a link to `to`. */
const meanwhile = <T>(at: string, to: string, call: () => T): T => {
  fs.renameSync(at, `${at}.aside`);
  fs.symlinkSync(to, at);
  try {
    return call();
  } finally {
    fs.unlinkSync(at);
    fs.renameSync(`${at}.aside`, at);
  }
};
/** How many files this process has open. */
const opened = () => fs.readdirSync(process.platform === "linux" ? "/proc/self/fd" : "/dev/fd").length;

test("readWithin reads a file of the folder, by a link in it too", linked, () => {
  eachWay(() =>
    twoFolders((ws) => {
      const at = (rel: string) => path.join(ws, rel);
      fs.mkdirSync(at("d/e"), { recursive: true });
      fs.writeFileSync(at("d/e/a.jl"), "é\n");
      fs.symlinkSync("e/a.jl", at("d/link.jl"));
      fs.symlinkSync("d/e", at("short"));
      const here = process.cwd(),
        before = opened();
      for (const rel of ["d/e/a.jl", "d/link.jl", "short/a.jl", "d/../d/e/a.jl"])
        assert.equal(readWithin(ws, at(rel)).toString("utf8"), "é\n", rel);
      const fd = openWithin(ws, at("d/e/a.jl"));
      assert.equal(fs.fstatSync(fd).size, 3);
      fs.closeSync(fd);
      assert.equal(process.cwd(), here);
      assert.equal(opened(), before);
    }),
  );
});

test("readWithin refuses what lies outside the folder, what isn't there and what is no file", linked, () => {
  eachWay(() =>
    twoFolders((ws, out) => {
      const at = (rel: string) => path.join(ws, rel);
      fs.symlinkSync(path.join(out, "b.jl"), at("b.jl"));
      fs.symlinkSync("loop.jl", at("loop.jl"));
      fs.mkdirSync(at("d.jl"));
      fs.writeFileSync(at("a.jl"), "a");
      execFileSync("mkfifo", [at("pipe.jl")]);
      const here = process.cwd(),
        before = opened();
      for (const rel of ["b.jl", "lin/b.jl", "lin/sub/c.jl", "loop.jl"])
        refused(() => readWithin(ws, at(rel)), `${rel} is outside the folder`, "link", 403);
      const far = path.join(out, "b.jl");
      refused(() => readWithin(ws, far), `${far} is outside the folder`, "link", 403);
      for (const rel of ["d.jl", "pipe.jl"]) // the pipe has no writer: nothing waits for one
        refused(() => readWithin(ws, at(rel)), `${rel} isn't a file`, "failed", 500);
      refused(() => readWithin("/dev", "/dev/null"), "null isn't a file", "failed", 500);
      refused(
        () => readWithin(ws, at("d.jl/none.jl")),
        "none.jl couldn't be read: no such file or directory",
        "failed",
        404,
      );
      refused(() => readWithin(ws, at("a.jl/none.jl")), "none.jl couldn't be read: not a directory", "failed", 404);
      assert.equal(process.cwd(), here);
      assert.equal(opened(), before);
    }),
  );
});

test("readWithin: a check gets where the opened file is, and what it throws arrives as it is", linked, () => {
  eachWay(() =>
    twoFolders((ws) => {
      const at = (rel: string) => path.join(ws, rel);
      fs.mkdirSync(at("d/.kept"), { recursive: true });
      for (const rel of ["d/a.jl", "d/.kept/a.jl"]) fs.writeFileSync(at(rel), rel);
      fs.symlinkSync(".kept/a.jl", at("d/link.jl"));
      const here = opened();
      const check = (rel: string) => {
        if (rel.split("/").some((part) => part.startsWith("."))) throw new Error(`not ${rel}`);
      };
      assert.equal(readWithin(ws, at("d/a.jl"), { check }).toString(), "d/a.jl");
      assert.throws(() => readWithin(ws, at("d/link.jl"), { check }), { name: "Error", message: "not d/.kept/a.jl" });
      // the file replaced once it is open: where it was
      const open = fs.openSync;
      const during = mock.method(fs, "openSync", (p: fs.PathLike, flags: number) => {
        const fd = open(p, flags);
        if (path.basename(String(p)) === "a.jl") {
          fs.writeFileSync(at("d/b.jl"), "d/a.jl");
          fs.renameSync(at("d/b.jl"), at("d/a.jl"));
        }
        return fd;
      });
      const seen: string[] = [];
      try {
        assert.equal(readWithin(ws, at("d/a.jl"), { check: (rel) => void seen.push(rel) }).toString(), "d/a.jl");
      } finally {
        during.mock.restore();
      }
      assert.deepEqual(seen, ["d/a.jl"]);
      assert.equal(opened(), here);
    }),
  );
});

/** A file, what of its path is another one meanwhile, and what that leads to. */
const others: [file: string, moved: string, to: string][] = [
  ["d/b.jl", "d", ""],
  ["d/sub/c.jl", "d", ""],
  ["d/sub/c.jl", "d/sub", "sub"],
  ["d/b.jl", "d/b.jl", "b.jl"],
];
const withOthers = (run: (ws: string, at: (rel: string) => string, out: string) => void) =>
  twoFolders((ws, out) => {
    fs.mkdirSync(path.join(ws, "d/sub"), { recursive: true });
    for (const rel of ["d/b.jl", "d/sub/c.jl"]) fs.writeFileSync(path.join(ws, rel), "mine");
    const here = process.cwd(),
      before = opened();
    run(ws, (rel) => path.join(ws, rel), out);
    assert.equal(process.cwd(), here);
    assert.equal(opened(), before);
  });
const no = (e: unknown) => e instanceof WriteError && [403, 404].includes(e.status);

test("readWithin: a file or a folder that is another one only while it is opened is refused", linked, () => {
  eachWay(() =>
    withOthers((ws, at, out) => {
      for (const [file, moved, to] of others) {
        const open = fs.openSync;
        const during = mock.method(fs, "openSync", (p: fs.PathLike, flags: number) =>
          meanwhile(at(moved), path.join(out, to), () => open(p, flags)),
        );
        try {
          assert.throws(() => readWithin(ws, at(file)), no, `${file} by ${moved}`);
        } finally {
          during.mock.restore();
        }
        assert.equal(readWithin(ws, at(file)).toString(), "mine");
      }
    }),
  );
});

test("readWithin: so is a folder that is another one only while it is gone into", linked, () => {
  untold(() =>
    withOthers((ws, at, out) => {
      for (const [file, moved, to] of others.slice(0, 3)) {
        const go = process.chdir;
        const during = mock.method(process, "chdir", (p: string) =>
          path.isAbsolute(p) ? go(p) : meanwhile(at(moved), path.join(out, to), () => go(p)),
        );
        try {
          assert.throws(() => readWithin(ws, at(file)), no, `${file} by ${moved}`);
        } finally {
          during.mock.restore();
        }
        assert.equal(readWithin(ws, at(file)).toString(), "mine");
      }
    }),
  );
});

test("readWithin while a folder and a file change places: the folder's own bytes, or none", linked, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pb-write-")));
  const ws = path.join(dir, "ws"),
    out = path.join(dir, "out");
  for (const [at, text] of [
    [path.join(ws, "d"), "mine"],
    [out, "other"],
  ]) {
    fs.mkdirSync(at, { recursive: true });
    fs.writeFileSync(path.join(at, "a.jl"), text);
  }
  fs.writeFileSync(path.join(ws, "b.jl"), "mine");
  fs.symlinkSync(out, path.join(ws, "d.link"));
  fs.symlinkSync(path.join(out, "a.jl"), path.join(ws, "b.jl.link"));
  // each in turn moved aside, a link put in its place, and back
  const busy = new Worker(
    `const fs = require("node:fs");
    const { workerData: at } = require("node:worker_threads");
    for (;;)
      for (const p of at) {
        fs.renameSync(p, p + ".aside"); fs.renameSync(p + ".link", p);
        fs.renameSync(p, p + ".link"); fs.renameSync(p + ".aside", p);
      }`,
    { eval: true, workerData: [path.join(ws, "d"), path.join(ws, "b.jl")] },
  );
  try {
    await new Promise((started) => busy.once("online", started));
    const read = { mine: 0, refused: 0 };
    eachWay(() => {
      for (const until = Date.now() + 1500; Date.now() < until; )
        for (const rel of ["d/a.jl", "b.jl"])
          try {
            assert.equal(readWithin(ws, path.join(ws, rel)).toString(), "mine");
            read.mine++;
          } catch (e) {
            if (!(e instanceof WriteError)) throw e;
            read.refused++;
          }
    });
    assert.ok(read.mine > 0 && read.refused > 0, JSON.stringify(read));
  } finally {
    await busy.terminate();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
