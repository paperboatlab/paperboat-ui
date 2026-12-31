// A web page for the browser (webPage.ts, app-server.js servePage): Open in browser only on .html, the URL the app's
// server answers at /page/<path>, the files beside the page served sandboxed, never a hidden one or one out of the folder.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { isOwnHost, PAGE_ROUTE as SERVER_ROUTE, pageFile, servePage } from "../src/app-server.js";
import { isWebPage, PAGE_ROUTE, pageUrl, webPageItem } from "../src/offers/webPage.ts";

test("Open in browser is offered on a web page only, at the server's /page/ URL", () => {
  assert.equal(PAGE_ROUTE, SERVER_ROUTE);
  assert.ok(isWebPage("site/index.html") && isWebPage("A.HTM"));
  assert.ok(!isWebPage("notes.md") && !isWebPage("html") && !isWebPage("page.html.jl"));
  assert.equal(pageUrl("my site/a#1.html", "http://localhost:5"), "http://localhost:5/page/my%20site/a%231.html");
  const opened: string[] = [];
  const item = webPageItem("site/index.html", (p) => opened.push(p));
  assert.ok(item && typeof item === "object" && "run" in item);
  assert.equal(item.label, "Open in browser");
  item.run();
  assert.deepEqual(opened, ["site/index.html"]);
  assert.equal(webPageItem("main.jl"), null);
});

test("pageFile gives a file under the folder, never a hidden one, one out of it or through a link out", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "page-"));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "out-"));
  fs.mkdirSync(path.join(root, "site/img"), { recursive: true });
  fs.mkdirSync(path.join(root, ".paperboat"));
  fs.writeFileSync(path.join(root, "site/index.html"), "<p>hi</p>");
  fs.writeFileSync(path.join(root, "site/img/a b.png"), "png");
  fs.writeFileSync(path.join(root, ".paperboat/hub.toml"), "x");
  fs.writeFileSync(path.join(out, "secret"), "s");
  fs.symlinkSync(out, path.join(root, "away"));
  // links that stay in the folder: to a hidden file and folder, and to a file that shows
  fs.symlinkSync("../.paperboat/hub.toml", path.join(root, "site/conf.txt"));
  fs.symlinkSync(".paperboat", path.join(root, "kept"));
  fs.symlinkSync("index.html", path.join(root, "site/same.html"));
  const real = fs.realpathSync(root);
  assert.equal(pageFile(root, "/page/site/index.html"), path.join(real, "site/index.html"));
  assert.equal(pageFile(root, "/page/site/img/a%20b.png"), path.join(real, "site/img/a b.png"));
  assert.equal(pageFile(root, "/page/site/same.html"), path.join(real, "site/index.html"));
  for (const bad of [
    "/page/.paperboat/hub.toml",
    "/page/site/../../etc/passwd",
    "/page/site/%2e%2e/%2e%2e/x",
    "/page/away/secret",
    "/page/site/conf.txt",
    "/page/kept/hub.toml",
    "/page/site%2F..%2F.paperboat%2Fhub.toml",
    "/page/%2F.paperboat%2Fhub.toml",
    "/page/site%2Findex.html",
    "/page/site",
    "/page/",
    "/page/site//index.html",
    "/page/%E0%A4%A",
    "/api/site/index.html",
  ])
    assert.equal(pageFile(root, bad), null, bad);
});

/** A server on a port of its own answering with servePage from the folder `root()` answers, and one request to it as a
 *  browser sends it (`fetch` sets `sec-fetch-mode` itself). */
async function pages(root: () => string, options?: { scripts?: boolean }, route = (p: string) => p) {
  const server = http.createServer((req, res) =>
    servePage(req, res, root(), route(new URL(req.url!, "http://x").pathname), options),
  );
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  const get = (url: string, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((done, fail) =>
      http
        .get({ host: "127.0.0.1", port, path: url, headers }, (r) => {
          let body = "";
          r.setEncoding("utf8");
          r.on("data", (d) => (body += d));
          r.on("end", () => done({ status: r.statusCode!, headers: r.headers, body }));
        })
        .on("error", fail),
    );
  return { server, port, get };
}
const NAVIGATE = { "sec-fetch-mode": "navigate" };
// a script's request from the sandboxed page: CORS, `Origin: null`, no Referer
const SCRIPT = { "sec-fetch-mode": "cors", origin: "null" };
const folder = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "page-"));
  fs.writeFileSync(path.join(root, "index.html"), "<script type=module src=app.js></script>");
  fs.writeFileSync(path.join(root, "app.js"), "export {}");
  return root;
};

test("servePage answers with the file's type, sandboxed, and only to a request to its own host", async () => {
  const root = folder();
  const { server, port, get } = await pages(() => root);
  try {
    const page = await get("/page/index.html");
    assert.equal(page.status, 200);
    assert.equal(page.headers["content-type"], "text/html; charset=utf-8");
    assert.match(String(page.headers["content-security-policy"]), /^sandbox /);
    assert.doesNotMatch(String(page.headers["content-security-policy"]), /allow-same-origin/);
    assert.equal(page.body, "<script type=module src=app.js></script>");
    assert.equal((await get("/page/missing.html")).status, 404);
    assert.equal((await get("/page/missing.html", NAVIGATE)).status, 404);
    // DNS rebinding: another name pointed at 127.0.0.1 gets nothing
    const as = async (host: string) => (await get("/page/index.html", { host })).status;
    assert.equal(await as(`evil.example:${port}`), 421);
    assert.equal(await as(`127.0.0.1.evil.example:${port}`), 421);
    assert.equal(await as("localhost:1"), 421, "another port");
    assert.equal(await as(`localhost:${port}`), 200);
    assert.equal(await as(`[::1]:${port}`), 200);
  } finally {
    server.close();
  }
});

test("without the app's word no answer lets a page's scripts read it, whatever the request says of itself", async () => {
  const root = folder();
  fs.writeFileSync(path.join(root, "face.woff2"), "font");
  fs.writeFileSync(path.join(root, "data.json"), "{}");
  const options: { scripts?: boolean } = { scripts: true };
  const { server, port, get } = await pages(() => root, options);
  const at = `http://127.0.0.1:${port}`;
  try {
    // the address a page had while its folder was trusted
    const kept = String((await get("/page/index.html", NAVIGATE)).headers.location);
    for (const said of [undefined, false, "yes", 1]) {
      options.scripts = said as boolean;
      for (const origin of ["null", at, "https://elsewhere.example"])
        for (const referer of [`${at}/page/index.html`, at + kept, "https://elsewhere.example/"])
          for (const file of ["index.html", "app.js", "data.json", "face.woff2"])
            for (const dir of ["/page/", kept.replace("index.html", "")]) {
              const r = await get(dir + file, { ...SCRIPT, origin, referer });
              assert.equal(r.status, 200);
              assert.equal(r.headers["access-control-allow-origin"], undefined, `${file} ${origin} ${referer}`);
            }
      // its scripts run; a navigation stays at the plain address, or is sent back to it
      const page = await get("/page/index.html?x=1", NAVIGATE);
      assert.equal(page.status, 200);
      assert.match(String(page.headers["content-security-policy"]), /^sandbox allow-scripts /);
      const old = await get(`${kept}?x=1`, NAVIGATE);
      assert.deepEqual([old.status, old.headers.location], [302, "/page/index.html?x=1"]);
    }
  } finally {
    server.close();
  }
});

test("a page whose scripts run reads its files only by the address with the open folder's key", async () => {
  let root = folder();
  const { server, port, get } = await pages(() => root, { scripts: true });
  try {
    // a navigation is sent on to the keyed address, its query kept
    const moved = await get("/page/index.html?x=1", NAVIGATE);
    assert.equal(moved.status, 302);
    const at = String(moved.headers.location);
    const key = /^\/page\/(~[A-Za-z0-9_-]{32})\/index\.html\?x=1$/.exec(at)?.[1];
    assert.ok(key, at);
    assert.equal((await get(at, NAVIGATE)).status, 200);

    assert.match(
      String((await get(at, NAVIGATE)).headers["content-security-policy"]),
      /^sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads$/,
    );
    const read = await get(`/page/${key}/app.js`, SCRIPT);
    assert.equal(read.status, 200);
    assert.equal(read.headers["access-control-allow-origin"], "null");
    assert.equal((await get(`/page/${key}/app.js`)).headers["access-control-allow-origin"], undefined);
    // without the key: the file as before, but no script of another origin reads it, whatever its Referer
    for (const referer of [undefined, `http://127.0.0.1:${port}/`, "https://elsewhere.example/"]) {
      const other = await get("/page/app.js", { ...SCRIPT, ...(referer && { referer }) });
      assert.equal(other.status, 200);
      assert.equal(other.headers["access-control-allow-origin"], undefined, String(referer));
    }
    // a key that is not this folder's: nothing by script, and a navigation gets the right one
    const wrong = `~${"a".repeat(32)}`;
    assert.equal((await get(`/page/${wrong}/app.js`, SCRIPT)).status, 404);
    assert.equal((await get(`/page/${wrong}/index.html`, NAVIGATE)).headers.location, `/page/${key}/index.html`);

    // another folder opened: the old key is nothing
    root = folder();
    assert.equal((await get(`/page/${key}/app.js`, SCRIPT)).status, 404);
    const now = String((await get("/page/index.html", NAVIGATE)).headers.location);
    assert.notEqual(now, `/page/${key}/index.html`);
  } finally {
    server.close();
  }
});

test("a server's own route through servePage keeps its name in the keyed address", async () => {
  const root = folder();
  // as Malachite's /site/: a folder's address answers its index.html
  const { server, get } = await pages(
    () => root,
    { scripts: true },
    (p) => `/page/${p.slice("/site/".length)}${p.endsWith("/") ? "index.html" : ""}`,
  );
  try {
    const at = String((await get("/site/", NAVIGATE)).headers.location);
    assert.match(at, /^\/site\/~[A-Za-z0-9_-]{32}\/$/);
    assert.equal((await get(at, NAVIGATE)).body, "<script type=module src=app.js></script>");
    assert.equal((await get(`${at}app.js`, SCRIPT)).headers["access-control-allow-origin"], "null");
  } finally {
    server.close();
  }
});

test("isOwnHost takes only localhost, 127.0.0.1 or [::1] with the port the request came in on", () => {
  const req = (host: string | undefined, localPort = 5173) =>
    ({ headers: { host }, socket: { localPort } }) as unknown as http.IncomingMessage;
  for (const h of ["localhost:5173", "127.0.0.1:5173", "[::1]:5173", "LOCALHOST:5173"]) assert.ok(isOwnHost(req(h)), h);
  for (const h of ["evil.example:5173", "localhost.evil.example:5173", "127.0.0.1:80", "localhost", "", undefined])
    assert.ok(!isOwnHost(req(h)), String(h));
  assert.ok(isOwnHost(req("localhost", 80)), "no port on port 80");
});
