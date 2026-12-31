// The page a link to a shared hub opens (@paperboatlab/ui/join-server), as the server sends it: the same for every
// code, its one style and script allowed by their hashes, nothing from another host, the Launcher's tokens as
// tokens.css has them, and the headers that keep the code and the names where they belong. What it does in a browser is
// joinPageBrowser.test.ts.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { inviteWords } from "../src/hub/inviteWords.js";
import { isLocalNetworkHost } from "../src/hub/localHost.js";
import { JOIN_PATH, joinHeaders, renderJoinPage, sendJoinPage } from "../src/join-server.js";

const page = renderJoinPage();
const doc = new JSDOM(page).window.document;
const style = [...doc.querySelectorAll("style")];
const script = [...doc.querySelectorAll("script")];
const hash = (text: string) => `'sha256-${crypto.createHash("sha256").update(text).digest("base64")}'`;

test("one style and one script, each allowed by its hash, and nothing else from anywhere", () => {
  assert.equal(style.length, 1);
  assert.equal(script.length, 1);
  const csp = joinHeaders()["content-security-policy"]!;
  const rules = Object.fromEntries(csp.split("; ").map((r) => [r.split(" ")[0], r.slice(r.indexOf(" ") + 1)]));
  assert.deepEqual(rules, {
    "default-src": "'none'",
    "script-src": hash(script[0]!.textContent!),
    "style-src": hash(style[0]!.textContent!),
    "img-src": "data:",
    "font-src": "data:",
    "connect-src": "'self'",
    "form-action": "'none'",
    "frame-ancestors": "'none'",
    "base-uri": "'none'",
  });
  assert.equal(doc.querySelectorAll("[style]").length, 0, "no inline style attribute");
  for (const el of doc.querySelectorAll("*"))
    for (const { name } of [...el.attributes]) assert.doesNotMatch(name, /^on/i, `no inline event handler ${name}`);
  assert.equal(doc.querySelectorAll("[src], link:not([rel=icon])").length, 0);
  assert.doesNotMatch(page, /url\((?!data:)/);
  assert.doesNotMatch(page.replaceAll("http://www.w3.org/2000/svg", ""), /https?:\/\//);
  assert.doesNotMatch(script[0]!.textContent!, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
  assert.match(style[0]!.textContent!, /font-family:"Schibsted Grotesk".*src:url\(data:font\/woff2/s);
  assert.match(style[0]!.textContent!, /font-family:"Paperboat Wordmark"/);
});

test("what a link that lets nobody in says, with who invited where the server says", () => {
  const { over } = inviteWords();
  const used = "This link has been used. It worked once.";
  assert.deepEqual(over("used", "Mika"), [used, "Ask Mika for a new one."]);
  assert.deepEqual(over("used"), [used, "Ask whoever sent it for a new one."]);
  assert.deepEqual(over("used", "Mika", true), [used, "For a new one, run paperboat share on the server."]);
  assert.deepEqual(over("full", "Mika"), ["This hub is full.", "Ask Mika to make room, then open the link again."]);
  assert.equal(over("full")[1], "Ask whoever sent it to make room, then open the link again.");
  assert.deepEqual(over("off", "Mika"), ["This link no longer works.", "Ask whoever sent it for a new one."]);
});

test("the page says the kit's words, written into it and into its script", () => {
  const words = inviteWords();
  assert.equal(doc.getElementById("host")!.textContent, words.host);
  assert.equal(doc.querySelector('label[for="name"]')!.textContent, words.yourName);
  assert.equal(doc.getElementById("join")!.textContent, words.join);
  assert.equal(doc.getElementById("again")!.textContent, words.tryAgain);
  assert.equal(doc.getElementById("plain")!.textContent, words.unencrypted);
  assert.ok(script[0]!.textContent!.endsWith(`((${inviteWords})(), ${isLocalNetworkHost});`));
});

test("the computer's own network: itself, a .local name and private addresses, and nothing further", () => {
  for (const host of [
    "localhost",
    "127.0.0.1",
    "[::1]",
    "furuta-lab.local",
    "Server.LOCAL.",
    "10.0.0.7",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.5",
    "169.254.10.20",
    "[fd12:3456::1]",
    "[fc00::2]",
    "[fe80::1]",
    "[febf::1]",
  ])
    assert.equal(isLocalNetworkHost(host), true, host);
  for (const host of [
    "furuta-lab.example.ts.net",
    "local",
    "local.example.org",
    "172.15.0.1",
    "172.32.0.1",
    "192.169.0.1",
    "11.0.0.1",
    "100.64.0.1",
    "8.8.8.8",
    "10.0.0.1.example.org",
    "[2001:db8::1]",
    "[fd::1]",
    "[fec0::1]",
  ])
    assert.equal(isLocalNetworkHost(host), false, host);
});

test("the headers keep the address and the answer to this page, and let nothing frame it", () => {
  const h = joinHeaders();
  assert.equal(h["content-type"], "text/html; charset=utf-8");
  assert.equal(h["cache-control"], "no-store");
  assert.equal(h["referrer-policy"], "no-referrer");
  assert.equal(h["x-content-type-options"], "nosniff");
  assert.equal(h["x-frame-options"], "DENY");
});

test("the page's colours are tokens.css's, light and dark", () => {
  const css = fs.readFileSync(new URL("../src/tokens.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({
    sels: sel!
      .trim()
      .split(",")
      .map((s) => s.trim()),
    decls: Object.fromEntries([...body!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, k, v]) => [k, v!.trim()])),
  }));
  const token = (name: string, where: string[]): string => {
    let value: string | undefined;
    for (const selector of where)
      for (const b of blocks) if (b.sels.includes(selector) && b.decls[name] !== undefined) value = b.decls[name];
    assert.ok(value, `${name} is in tokens.css`);
    const ref = /^var\((--[\w-]+)\)$/.exec(value);
    return ref ? token(ref[1]!, where) : value.toLowerCase();
  };
  const vars = (block: string) =>
    Object.fromEntries(
      block
        .split(";")
        .filter(Boolean)
        .map((d) => [d.slice(0, d.indexOf(":")), d.slice(d.indexOf(":") + 1).toLowerCase()]),
    );
  const text = style[0]!.textContent!;
  const light = vars(/:root\{color-scheme:light dark;([^}]*)\}/.exec(text)![1]!);
  const dark = vars(/@media \(prefers-color-scheme:dark\)\{:root\{([^}]*)\}\}/.exec(text)![1]!);
  delete light["--logo"];
  delete dark["--logo"];
  for (const [name, value] of Object.entries(light)) assert.equal(value, token(name, [":root"]), `light ${name}`);
  for (const [name, value] of Object.entries(dark))
    assert.equal(value, token(name, [":root", ':root[data-theme="dark"]']), `dark ${name}`);
  assert.deepEqual(Object.keys(dark), Object.keys(light));
  assert.equal(token("--person-1", [":root"]), "#b0287c");
});

test("the page is the same for every code, and sendJoinPage answers it", async () => {
  assert.equal(renderJoinPage(), page);
  const server = http.createServer((_, res) => sendJoinPage(res));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${JOIN_PATH}`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-security-policy"), joinHeaders()["content-security-policy"]);
    assert.equal(await r.text(), page);
  } finally {
    server.close();
  }
});
