// Web parts (simplicial#400): what a page loads of the toolkits installed beside it, and the modules it shares with them.
// The loader takes only its own server's files under the list's path, each toolkit's CSS and JS, and calls register(host)
// in the list's order; one that fails is named and the rest still load. The build gives each shared module an entry
// of its own that re-exports the page's copy (a CommonJS module's names read at build time), and the import map.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { JSDOM } from "jsdom";
import { loadWebParts, webPartUrl, WEB_PART_SHARED } from "../src/webparts/index.ts";
import { sharedModules, WEB_PART_SHARED as SHARED_IN_NODE } from "../src/webparts/build.js";

const ORIGIN = "http://127.0.0.1:30471";
const LIST = "/__paperboat/toolkits";

test("a part's file is this server's, under the list's path, in the toolkit's own folder; nothing else", () => {
  const ok = (name: string, file: "index.js" | "index.css", url: unknown) => webPartUrl(LIST, name, file, url, ORIGIN);
  assert.equal(
    ok("opencv", "index.js", "/__paperboat/toolkits/opencv/index.js"),
    `${ORIGIN}/__paperboat/toolkits/opencv/index.js`,
  );
  assert.equal(
    ok("opencv", "index.css", `${ORIGIN}/__paperboat/toolkits/opencv/index.css`),
    `${ORIGIN}/__paperboat/toolkits/opencv/index.css`,
  );
  assert.equal(
    ok("opencv", "index.js", "https://evil.example/__paperboat/toolkits/opencv/index.js"),
    undefined,
    "another site",
  );
  assert.equal(
    ok("opencv", "index.js", "//evil.example/__paperboat/toolkits/opencv/index.js"),
    undefined,
    "another site, scheme-relative",
  );
  assert.equal(ok("opencv", "index.js", "/__paperboat/toolkits/control/index.js"), undefined, "another toolkit's");
  assert.equal(
    ok("opencv", "index.js", "/__paperboat/toolkits/opencv/../../x/index.js"),
    undefined,
    "out of its folder",
  );
  assert.equal(ok("opencv", "index.js", "/__paperboat/toolkits/opencv/other.js"), undefined, "not its bundle");
  assert.equal(ok("opencv", "index.js", "/__paperboat/toolkits/opencv/index.js?x=1"), undefined, "a query");
  assert.equal(ok("opencv", "index.js", "data:text/javascript,alert(1)"), undefined, "a data URL");
  assert.equal(ok("opencv", "index.js", "javascript:alert(1)"), undefined);
  assert.equal(ok("..", "index.js", "/__paperboat/toolkits/../index.js"), undefined, "a name that leaves the folder");
  assert.equal(ok(".hidden", "index.js", "/__paperboat/toolkits/.hidden/index.js"), undefined);
  assert.equal(ok("a/b", "index.js", "/__paperboat/toolkits/a/b/index.js"), undefined);
  assert.equal(ok("opencv", "index.js", 42), undefined);
  assert.equal(
    webPartUrl("https://evil.example/list", "opencv", "index.js", "https://evil.example/list/opencv/index.js", ORIGIN),
    undefined,
    "a list elsewhere",
  );
  assert.equal(
    webPartUrl("//evil.example/list", "opencv", "index.js", "//evil.example/list/opencv/index.js", ORIGIN),
    undefined,
  );
});

type Host = { kinds: string[]; registerInstrument: (kind: string) => void };
const newHost = (): Host => {
  const h: Host = {
    kinds: [],
    registerInstrument: (k) => {
      h.kinds.push(k);
    },
  };
  return h;
};
const reply = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

test("each part's CSS is linked and its register(host) called, in the list's order; a failure is named, the rest load", async () => {
  const doc = new JSDOM("<!doctype html><head></head>").window.document;
  const host = newHost();
  const asked: string[] = [];
  const modules: Record<string, unknown> = {
    [`${ORIGIN}${LIST}/alpha/index.js`]: { register: (h: Host) => h.registerInstrument("alpha") },
    [`${ORIGIN}${LIST}/beta/index.js`]: { register: (h: Host) => h.registerInstrument("beta") },
    [`${ORIGIN}${LIST}/nothing/index.js`]: {},
    [`${ORIGIN}${LIST}/throws/index.js`]: {
      register: () => {
        throw new Error("host.registerAnalysis is not a function");
      },
    },
  };
  // beta is slower to load than alpha: register still goes in the list's order
  const load = async (url: string) => {
    asked.push(url);
    if (url.includes("/beta/")) await new Promise((r) => setTimeout(r, 20));
    if (url.includes("/missing/")) throw new TypeError('Failed to resolve module specifier "@paperboatlab/ui/editor"');
    return modules[url];
  };
  const list = [
    { name: "beta", js: `${LIST}/beta/index.js`, css: `${LIST}/beta/index.css` },
    { name: "alpha", js: `${LIST}/alpha/index.js` },
    { name: "missing", js: `${LIST}/missing/index.js` },
    { name: "nothing", js: `${LIST}/nothing/index.js` },
    { name: "throws", js: `${LIST}/throws/index.js` },
    { name: "elsewhere", js: "https://evil.example/x.js", css: "https://evil.example/x.css" },
  ];
  const got = await loadWebParts({
    list: LIST,
    host,
    origin: ORIGIN,
    document: doc,
    fetch: (u) => (asked.push(String(u)), reply(list)),
    load,
  });
  assert.deepEqual(host.kinds, ["beta", "alpha"]);
  assert.deepEqual(
    got.map((r) => [r.name, r.error === undefined]),
    [
      ["beta", true],
      ["alpha", true],
      ["missing", false],
      ["nothing", false],
      ["throws", false],
      ["elsewhere", false],
    ],
  );
  assert.match(got[2].error!, /@paperboatlab\/ui\/editor/);
  assert.match(got[3].error!, /register\(host\)/);
  assert.match(got[4].error!, /registerAnalysis/);
  assert.match(got[5].error!, /not served by this page's server/);
  assert.equal(asked[0], LIST, "the list from the page's own server");
  assert.ok(!asked.some((u) => u.includes("evil")), "nothing asked of another site");
  const links = [...doc.querySelectorAll("link[rel=stylesheet]")].map((l) => l.getAttribute("href"));
  assert.deepEqual(links, [`${ORIGIN}${LIST}/beta/index.css`]);
  assert.equal(doc.querySelector("link")?.getAttribute("data-web-part"), "beta");
});

test("no list (another server, a page opened from a file, no toolkits) is no parts, and nothing throws", async () => {
  const host = newHost();
  const doc = new JSDOM("").window.document;
  for (const fetch of [
    () => reply({ error: "x" }, 404),
    () => reply({ not: "a list" }),
    () => Promise.reject(new TypeError("Failed to fetch")),
    () => Promise.resolve(new Response("<html>", { status: 200 })),
  ]) {
    assert.deepEqual(
      await loadWebParts({
        list: LIST,
        host,
        origin: ORIGIN,
        document: doc,
        fetch,
        load: () => assert.fail("nothing to load"),
      }),
      [],
    );
  }
  // a list somewhere else is never asked
  assert.deepEqual(
    await loadWebParts({
      list: "https://evil.example/list",
      host,
      origin: ORIGIN,
      document: doc,
      fetch: () => assert.fail("asked another site"),
      load: () => assert.fail(),
    }),
    [],
  );
  assert.deepEqual(host.kinds, []);
});

test("the shared modules: React's and the kit's, what a toolkit's bundle keeps external", () => {
  for (const s of [
    "react",
    "react/jsx-runtime",
    "react-dom",
    "react-dom/client",
    "@paperboatlab/ui",
    "@paperboatlab/ui/plot",
    "@paperboatlab/ui/scope",
  ])
    assert.ok(WEB_PART_SHARED.includes(s), s);
  assert.equal(SHARED_IN_NODE, WEB_PART_SHARED, "one list, for the page and its build script");
});

test("each shared module is an entry that re-exports the page's own copy: a part gets the same React and kit as the page", async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "webparts-"));
  try {
    const shared = await sharedModules({
      esbuild,
      specifiers: ["react", "react/jsx-runtime", "./src/values/format.ts"],
      resolveDir: process.cwd(),
    });
    assert.deepEqual(shared.importMap, {
      imports: {
        react: "/shared/react.js",
        "react/jsx-runtime": "/shared/react/jsx-runtime.js",
        "./src/values/format.ts": "/shared/src/values/format.ts.js",
      },
    });
    assert.match(shared.importMapTag, /^<script type="importmap">\{"imports":\{"react":"\/shared\/react\.js",/);
    // the page: its own React and the kit's numbers, kept for the test
    await esbuild.build({
      stdin: {
        contents:
          'import * as R from "react"; import { formatNumber } from "./src/values/format.ts"; globalThis.page = { R, formatNumber };',
        resolveDir: process.cwd(),
        loader: "ts",
        sourcefile: "main.ts",
      },
      entryPoints: shared.entryPoints,
      plugins: [shared.plugin],
      bundle: true,
      splitting: true,
      format: "esm",
      outdir: out,
      logLevel: "silent",
    });
    // the stdin entry and the shared ones, one copy each of React and the kit's module in chunks they share
    const main = fs.readdirSync(out).find((f) => f.startsWith("stdin"))!;
    await import(pathToFileURL(path.join(out, main)).href);
    const page = (globalThis as unknown as { page: { R: typeof import("react"); formatNumber: unknown } }).page;
    const react = await import(pathToFileURL(path.join(out, "shared/react.js")).href);
    const jsx = await import(pathToFileURL(path.join(out, "shared/react/jsx-runtime.js")).href);
    const kit = await import(pathToFileURL(path.join(out, "shared/src/values/format.ts.js")).href);
    assert.equal(react.useState, page.R.useState, "the page's React, named exports");
    assert.equal(react.default.useState, page.R.useState, 'and as the default (import React from "react")');
    assert.equal(typeof jsx.jsx, "function");
    assert.equal(kit.formatNumber, page.formatNumber, "the page's copy of the kit's module");
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test("a module with nothing to share is a build error, named", async () => {
  await assert.rejects(
    sharedModules({ esbuild, specifiers: ["no-such-module-here"], resolveDir: process.cwd() }),
    /no-such-module-here/,
  );
});
