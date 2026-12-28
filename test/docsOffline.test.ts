// The check of an app's docs export (docs-offline.js) on a small export of its own. Its reader stands in for Malachite's:
// it draws each page over the written one, after the browser has jumped to the address's heading there, reads the theme
// once as it starts, and gets a picture late above a heading far down a long page.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mock, type TestContext, test } from "node:test";
import { type DocsOfflineApp, docsOffline } from "../src/docs-offline.js";
import { CHROMIUM, NO_CHROMIUM } from "./browser.ts";

// the check takes a path: the harness's Chromium may be a name
process.env.CHROME ||= spawnSync("sh", ["-c", 'command -v "$0"', CHROMIUM || ""], { encoding: "utf8" }).stdout.trim();

const PAGES = { "index.html": "Start", "guide.html": "Guide", "look.html": "Looks", "messages.html": "Messages" };

/** The stand-in reader. `keeps`: it goes back to the heading when the late picture has come, as the real one does. */
const reader = (keeps: boolean) => `
const pages = ${JSON.stringify(PAGES)};
const never = "https://allowed.example/base"; // an address it holds and never loads
// license (MIT): https://github.com/babel/babel/blob/main/packages/babel-helpers/LICENSE (as DOMPurify's build says it)
const make = (tag, props) => Object.assign(document.createElement(tag), props);
document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
const written = document.querySelector("article.doc");
const doc = make("article", { className: "pb-reader-doc", innerHTML: written.innerHTML });
const toc = make("nav", { className: "pb-reader-toc" });
for (const [page, title] of Object.entries(pages))
  toc.append(make("button", { className: "nm", textContent: title, onclick: () => (location.href = page) }));
const toHeading = () => document.getElementById(location.hash.slice(1))?.scrollIntoView();
setTimeout(() => {
  document.body.replaceChildren(toc, doc);
  toHeading();
  if (location.hash)
    setTimeout(() => doc.prepend(make("img", { src: "shots/late.svg", onload: ${keeps ? "toHeading" : "null"} })), 300);
}, 700);
addEventListener("keydown", (e) => {
  if (!e.ctrlKey || e.key !== "k") return;
  e.preventDefault();
  const box = make("input", {});
  box.setAttribute("role", "combobox");
  const found = make("div", {});
  const matches = () => Object.keys(pages).filter((page) => pages[page] === box.value);
  box.oninput = () => (found.innerHTML = matches().map((page) => '<div role="option">' + page + "</div>").join(""));
  box.onkeydown = (k) => k.key === "Enter" && (location.href = matches()[0]);
  toc.prepend(box, found);
  box.focus();
});
`;

const icon = '<meta charset="utf-8"><link rel="icon" href="/shots/light.svg">';
const written = (body: string) =>
  `<!doctype html><html><head>${icon}<link rel="stylesheet" href="reader.css">` +
  `<script type="module" src="reader.js"></script></head><body><article class="doc">${body}</article></body></html>`;
const long = "<p>More of the page.</p>".repeat(30);
const goesOn = (to: string) =>
  `<!doctype html><html><head>${icon}<meta http-equiv="refresh" content="0; url=../${to}"></head></html>`;
const picture = (height: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="${height}"></svg>`;

/** The export and the docs folder it came from, in a folder of the test's own; `more` replaces or adds files. */
function exported(t: TestContext, { keeps = true, more = {} as Record<string, string> } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docs-offline-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const kids = Object.entries(PAGES)
    .slice(1)
    .map(([page, title]) => ({ id: page.replace(".html", ""), title }));
  const files: Record<string, string> = {
    "reader/contents.json": JSON.stringify({ contents: { root: { id: "index", title: "Start", kids } } }),
    "reader/help.json": JSON.stringify({ help: { "tool.msg.lost": "messages#tool.msg.lost" } }),
    "reader.js": reader(keeps),
    "reader.css":
      "html { overflow-anchor: none } p { height: 40px } .pair-dark { display: none }" +
      "[data-theme=dark] .pair-dark { display: inline } [data-theme=dark] .pair-light { display: none }",
    "index.html": written(`<h1>Start</h1><a href="guide.html#far">the far part</a>`),
    "guide.html": written(`<h1>Guide</h1>${long}<h2 id="far">Far down</h2>${long}`),
    "look.html": written(
      `<h1>Looks</h1><img class="pair-light" src="shots/light.svg"><img class="pair-dark" src="shots/dark.svg">`,
    ),
    "messages.html": written(`<h1>Messages</h1>${long}<h2 id="tool.msg.lost">Lost</h2>${long}`),
    "help/tool.panel.far.html": goesOn("guide.html#far"),
    "help/tool.msg.lost.html": goesOn("messages.html#tool.msg.lost"),
    "shots/light.svg": picture(20),
    "shots/dark.svg": picture(20),
    "shots/late.svg": picture(400),
    ...more,
  };
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, "out", name)), { recursive: true });
    fs.writeFileSync(path.join(dir, "out", name), text);
  }
  const hub = path.join(dir, "docs");
  fs.mkdirSync(path.join(hub, "export/tool"), { recursive: true });
  fs.writeFileSync(path.join(hub, "export/tool/help-ids.json"), JSON.stringify({ ids: [{ id: "tool.panel.far" }] }));
  return { out: path.join(dir, "out"), hub };
}

const app: DocsOfflineApp = {
  contents: { rows: "Guide", page: "guide.html" },
  search: { words: "Messages", page: "messages.html" },
  link: { on: "index.html", name: "the far part", to: "guide.html#far" },
};

/** What the check says on the console while `run` runs. */
async function saying(run: () => Promise<void>) {
  const said: string[] = [];
  const keep = (line: unknown) => void said.push(String(line));
  const mocks = [mock.method(console, "error", keep), mock.method(console, "log", keep)];
  try {
    await run();
  } finally {
    for (const m of mocks) m.mock.restore();
  }
  return said;
}

test("an export that reads offline passes, with every step an app can ask for", { skip: NO_CHROMIUM }, async (t) => {
  const { out, hub } = exported(t);
  const said = await saying(() =>
    docsOffline(out, {
      ...app,
      help: { "tool.panel.far": "guide.html#far" },
      messages: "tool",
      hub,
      allow: [/^https:\/\/allowed\.example\//],
      steps: ({ page, base, at, landed, step }) =>
        step("its own step", async () => {
          await page.goto(`${base}help/tool.msg.lost.html`);
          await at("messages.html#tool.msg.lost");
          await landed('[id="tool.msg.lost"]');
        }),
    }),
  );
  assert.deepEqual(
    said.filter((line) => !/^\d+ files/.test(line)),
    [
      "ok: the start page draws the reader and its contents",
      "ok: a contents row moves to its page",
      "ok: a light and dark pair shows its light picture in the light theme",
      "ok: a light and dark pair shows its dark picture in the dark theme",
      "ok: search finds a page and goes to it",
      "ok: a link to a heading lands on it",
      "ok: the help id tool.panel.far lands on its heading",
      "ok: a tool message's help id lands on its section",
      "ok: its own step",
      "the docs export reads offline",
    ],
  );
});

test("a heading that a late picture pushes from the top fails it", { skip: NO_CHROMIUM }, async (t) => {
  const { out } = exported(t, { keeps: false });
  await saying(() =>
    assert.rejects(
      docsOffline(out, { ...app, allow: [/^https:\/\/allowed\.example\//] }),
      /1 problem\nerror: a link to a heading lands on it: the heading at the top of the view \(\d+ px\)$/,
    ),
  );
});

test("a file that asks another host fails it, and so does a help id with no page", { skip: NO_CHROMIUM }, async (t) => {
  const asks = written(`<h1>Looks</h1><img src="https://example.org/x.png">`);
  const { out, hub } = exported(t, { more: { "look.html": asks } });
  fs.writeFileSync(path.join(hub, "export/tool/help-ids.json"), JSON.stringify({ ids: [{ id: "tool.panel.gone" }] }));
  await saying(() =>
    assert.rejects(docsOffline(out, { ...app, search: { words: "Looks", page: "look.html" }, hub }), (e: Error) => {
      assert.match(e.message, /error: look\.html: <img src> loads https:\/\/example\.org\/x\.png/);
      assert.match(e.message, /error: requested https:\/\/example\.org\/x\.png/);
      assert.match(e.message, /error: reader\.js: holds https:\/\/allowed\.example\/base, which it may load/);
      assert.match(e.message, /error: help\/tool\.panel\.gone\.html: missing, a help id no page documents/);
      return true;
    }),
  );
});
