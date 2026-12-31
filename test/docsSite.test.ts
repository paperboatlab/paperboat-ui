// The docs an app's build puts beside its page (docs-site.js), without the reader itself: `fetch` answers here, and the
// Malachite in the cache is a stand-in that writes down what it was asked.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, mock, test, type TestContext } from "node:test";
import { docsSite, READER } from "../src/docs-site.js";

let dir = "";
let to = "";
beforeEach((t) => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "docs-site-"));
  to = path.join(dir, "dist/docs");
  const was = { ...process.env };
  process.env.XDG_CACHE_HOME = path.join(dir, "cache");
  delete process.env.CI;
  delete process.env.MALACHITE;
  (t as TestContext).after(() => {
    process.env = was;
    mock.restoreAll();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
const answers = (how: () => Promise<Response>) => mock.method(globalThis, "fetch", how).mock;
const cached = () =>
  fs.existsSync(path.join(dir, "cache")) ? fs.readdirSync(path.join(dir, "cache/paperboat-docs")) : [];
/** A Malachite in `at` whose export writes its arguments into the folder, or ends with `code`. */
const standIn = (at: string, code = 0) => {
  fs.mkdirSync(path.join(at, "server"), { recursive: true });
  fs.writeFileSync(
    path.join(at, "server/cli.ts"),
    `import fs from "node:fs";
const a = process.argv.slice(2);
if (${code}) process.exit(${code});
fs.mkdirSync(a[3], { recursive: true });
fs.writeFileSync(a[3] + "/asked.json", JSON.stringify(a));`,
  );
  return at;
};
const asked = () => JSON.parse(fs.readFileSync(path.join(to, "asked.json"), "utf8")) as string[];

test("a file that isn't the pinned one stops the build, on CI or not, and nothing of it is kept", async () => {
  const fetched = answers(async () => new Response("another file"));
  for (const ci of ["", "true"]) {
    process.env.CI = ci;
    await assert.rejects(
      docsSite("docs", to, "next"),
      /malachite-[\d.]+\.tar\.gz is not the pinned file: its sha256 is /,
    );
  }
  assert.equal(fetched.callCount(), 2, "asked for once each");
  assert.deepEqual(cached(), []);
  assert.equal(fs.existsSync(to), false);
});

test("with no connection the build goes on without docs and says so; on CI it stops", async () => {
  const fetched = answers(async () => {
    throw new Error("no route to github.com");
  });
  const said = mock.method(console, "warn", () => {}).mock;
  await docsSite("docs", to, "next");
  assert.equal(fetched.callCount(), 3, "it tries again before it gives up");
  assert.match(
    String(said.calls[0]?.arguments[0]),
    /^This build has no docs \(can't fetch .*no route to github\.com\)/,
  );
  assert.equal(fs.existsSync(to), false);

  process.env.CI = "true";
  await assert.rejects(docsSite("docs", to, "next"), /can't fetch .*no route to github\.com/);
  answers(async () => new Response("", { status: 503 }));
  await assert.rejects(docsSite("docs", to, "next"), /can't fetch .*it answered 503/);
});

test("the Malachite in the cache, or MALACHITE's, exports the docs; a page it finds wrong stops the build", async () => {
  const fetched = answers(async () => new Response("another file"));
  const kept = `cache/paperboat-docs/malachite-${READER.version}-${READER.sha256.slice(0, 16)}`;
  standIn(path.join(dir, kept));
  await docsSite("docs", to, "0.16.0");
  assert.deepEqual(asked(), ["hub", "site", "docs", to, "--check", "--version", "0.16.0"]);

  process.env.MALACHITE = standIn(path.join(dir, "mine"), 1);
  await assert.rejects(docsSite("docs", to, "next"), /docs doesn't export: what is wrong is above/);
  assert.equal(fetched.callCount(), 0);
});
