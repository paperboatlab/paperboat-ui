// A web page for the browser (webPage.ts, app-server.js servePage): Open in browser only on .html, the URL the app's
// server answers at /page/<path>, the files beside the page served sandboxed, never a hidden one or one out of the folder.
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
  fs.mkdirSync(path.join(root, ".malachite"));
  fs.writeFileSync(path.join(root, "site/index.html"), "<p>hi</p>");
  fs.writeFileSync(path.join(root, "site/img/a b.png"), "png");
  fs.writeFileSync(path.join(root, ".malachite/hub.toml"), "x");
  fs.writeFileSync(path.join(out, "secret"), "s");
  fs.symlinkSync(out, path.join(root, "away"));
  const real = fs.realpathSync(root);
  assert.equal(pageFile(root, "/page/site/index.html"), path.join(real, "site/index.html"));
  assert.equal(pageFile(root, "/page/site/img/a%20b.png"), path.join(real, "site/img/a b.png"));
  for (const bad of [
    "/page/.malachite/hub.toml",
    "/page/site/../../etc/passwd",
    "/page/site/%2e%2e/%2e%2e/x",
    "/page/away/secret",
    "/page/site",
    "/page/",
    "/page/site//index.html",
    "/page/%E0%A4%A",
    "/api/site/index.html",
  ])
    assert.equal(pageFile(root, bad), null, bad);
});

test("servePage answers with the file's type, sandboxed, and lets only its own pages' module scripts in", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "page-"));
  fs.writeFileSync(path.join(root, "index.html"), "<script type=module src=app.js></script>");
  fs.writeFileSync(path.join(root, "app.js"), "export {}");
  const server = http.createServer((req, res) => servePage(req, res, root, new URL(req.url!, "http://x").pathname));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const at = `127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    const page = await fetch(`http://${at}/page/index.html`);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get("content-type"), "text/html; charset=utf-8");
    assert.match(page.headers.get("content-security-policy")!, /^sandbox allow-scripts/);
    assert.doesNotMatch(page.headers.get("content-security-policy")!, /allow-same-origin/);
    assert.equal(await page.text(), "<script type=module src=app.js></script>");
    const own = await fetch(`http://${at}/page/app.js`, { headers: { origin: "null", referer: `http://${at}/` } });
    assert.equal(own.headers.get("access-control-allow-origin"), "null");
    assert.equal(own.headers.get("content-type"), "text/javascript; charset=utf-8");
    const other = await fetch(`http://${at}/page/app.js`, {
      headers: { origin: "null", referer: "https://elsewhere.example/" },
    });
    assert.equal(other.headers.get("access-control-allow-origin"), null);
    assert.equal((await fetch(`http://${at}/page/missing.html`)).status, 404);
    // DNS rebinding: another name pointed at 127.0.0.1 gets nothing
    const as = (host: string) =>
      new Promise<number>((done, fail) =>
        http
          .get(
            { host: "127.0.0.1", port: Number(at.split(":")[1]), path: "/page/index.html", headers: { host } },
            (r) => {
              r.resume();
              done(r.statusCode!);
            },
          )
          .on("error", fail),
      );
    const port = at.split(":")[1];
    assert.equal(await as(`evil.example:${port}`), 421);
    assert.equal(await as(`127.0.0.1.evil.example:${port}`), 421);
    assert.equal(await as("localhost:1"), 421, "another port");
    assert.equal(await as(`localhost:${port}`), 200);
    assert.equal(await as(`[::1]:${port}`), 200);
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
