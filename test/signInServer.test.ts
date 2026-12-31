// The self-contained Paperboat Launcher developer-code sign-in page (@paperboatlab/ui/sign-in-server): Launcher
// horizontal wordmark and tokens held to tokens.css, escaped hub display name, fields, errors, preserved values,
// hidden same-origin next/returnTo forwarding, XSS escaping, accessibility, zero-script / zero-fetch isolation,
// HTTP helpers, single-pass template placeholders, and unbundled Node ESM import from node_modules.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import {
  renderSignInPage,
  renderSignInStatusPage,
  renderSignInTemplate,
  SIGN_IN_CSP,
  SIGN_IN_PATH,
  SIGN_IN_PLACEHOLDERS,
  sendSignInPage,
  sendSignInStatusPage,
  signInHeaders,
} from "../src/sign-in-server.js";

const parse = (html: string) => new JSDOM(html).window.document;

// Read and resolve custom properties from src/tokens.css (same approach as test/terminal.test.ts).
const tokensCss = fs
  .readFileSync(new URL("../src/tokens.css", import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");
const tokenBlocks = [...tokensCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({
  sels: sel
    .trim()
    .split(",")
    .map((s) => s.trim()),
  decls: Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()])),
}));

function resolveToken(name: string, where: string[]): string {
  let value: string | undefined;
  for (const selector of where)
    for (const block of tokenBlocks)
      if (block.sels.includes(selector) && block.decls[name] !== undefined) value = block.decls[name];
  assert.ok(value, `${name} is defined in src/tokens.css`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  return ref ? resolveToken(ref[1], where) : value.toLowerCase();
}

function assertSelfContained(html: string) {
  assert.doesNotMatch(html, /<script\b/i, "no script tags");
  assert.doesNotMatch(html, /<link\b/i, "no external link tags");
  assert.doesNotMatch(html, /src="(?!data:)/i, "no non-data src attributes");
  assert.doesNotMatch(html, /url\((?!data:)/i, "no non-data CSS url() references");
  // Allow only the standard SVG XML namespace URI; forbid any other http(s) URL.
  const withoutSvgNs = html.replaceAll('xmlns="http://www.w3.org/2000/svg"', "");
  assert.doesNotMatch(withoutSvgNs, /https?:\/\//i, "no external http(s) URLs");
  const doc = parse(html);
  assert.equal(doc.querySelectorAll("script").length, 0);
  for (const el of doc.querySelectorAll("*"))
    for (const attr of [...el.attributes])
      assert.doesNotMatch(attr.name, /^on/i, `no inline event handler ${attr.name}`);
}

test("default sign-in page uses Paperboat Launcher wordmark, prominent hub name, fields, and accessibility landmarks", () => {
  const expectedSvg = fs.readFileSync(new URL("../src/marks/paperboat/horizontal.svg", import.meta.url), "utf8").trim();
  const html = renderSignInPage({ hubName: "Propulsion Lab" });
  assert.ok(html.startsWith("<!doctype html>\n"));
  assertSelfContained(html);
  assert.ok(html.includes(expectedSvg), "inlines src/marks/paperboat/horizontal.svg verbatim");
  assert.match(html, /font-family:"Schibsted Grotesk".*src:url\(data:font\/woff2;base64,/);
  assert.match(html, /font-family:"IBM Plex Mono".*src:url\(data:font\/woff2;base64,/);
  assert.doesNotMatch(html, /Launcher/, "omits 'Launcher' label from the wordmark card");

  const doc = parse(html);
  assert.equal(doc.documentElement.getAttribute("lang"), "en");
  assert.equal(doc.documentElement.getAttribute("data-app"), "paperboat");
  assert.equal(doc.documentElement.getAttribute("data-theme"), null);
  assert.equal(doc.querySelector('meta[charset="utf-8"]') !== null, true);
  assert.equal(
    doc.querySelector('meta[name="viewport"]')?.getAttribute("content"),
    "width=device-width, initial-scale=1",
  );
  assert.equal(doc.title, "Propulsion Lab — Paperboat");

  const svg = doc.querySelector("header .pb-logo svg");
  assert.ok(svg);
  assert.equal(svg.getAttribute("viewBox"), "0 0 635.7245 96.44");
  assert.equal(svg.querySelector("title")?.textContent, "Paperboat");
  assert.equal(svg.querySelector("#horizontal-word-paperboat")?.textContent, "paperboat");
  assert.ok(svg.querySelector("#horizontal-sail") && svg.querySelector("#horizontal-hull"));

  const main = doc.querySelector("main");
  const h1 = doc.querySelector("header h1");
  assert.ok(main && h1);
  assert.equal(h1.textContent, "Propulsion Lab");
  assert.equal(main.getAttribute("aria-labelledby"), h1.id);

  assert.equal(doc.querySelector("main > p")?.textContent, "Enter the developer code for this shared hub.");

  const form = doc.querySelector("form");
  assert.ok(form);
  assert.equal(form.getAttribute("method"), "post");
  assert.equal(form.getAttribute("action"), SIGN_IN_PATH);
  assert.equal(form.querySelector('input[type="hidden"]'), null);

  const codeLabel = doc.querySelector('label[for="code"]');
  const codeInput = doc.querySelector("input#code");
  assert.equal(codeLabel?.textContent, "Code");
  assert.ok(codeInput);
  assert.equal(codeInput.getAttribute("name"), "code");
  assert.equal(codeInput.getAttribute("type"), "text");
  assert.equal(codeInput.getAttribute("autocomplete"), "off");
  assert.equal(codeInput.getAttribute("autocapitalize"), "none");
  assert.equal(codeInput.getAttribute("autocorrect"), "off");
  assert.equal(codeInput.getAttribute("spellcheck"), "false");
  assert.equal(codeInput.hasAttribute("required"), true);
  assert.equal(codeInput.hasAttribute("autofocus"), true);
  assert.equal(codeInput.hasAttribute("value"), false);
  assert.equal(codeInput.getAttribute("aria-invalid"), null);

  const nameLabel = doc.querySelector('label[for="name"]');
  const nameInput = doc.querySelector("input#name");
  assert.equal(nameLabel?.textContent, "Your name");
  assert.ok(nameInput);
  assert.equal(nameInput.getAttribute("name"), "name");
  assert.equal(nameInput.getAttribute("type"), "text");
  assert.equal(nameInput.getAttribute("autocomplete"), "name");
  assert.equal(nameInput.getAttribute("maxlength"), "60");
  assert.equal(nameInput.hasAttribute("required"), true);
  assert.equal(nameInput.hasAttribute("autofocus"), false);
  assert.equal(nameInput.getAttribute("value"), "");
  assert.equal(nameInput.getAttribute("aria-invalid"), null);

  const button = doc.querySelector("button");
  assert.equal(button?.getAttribute("type"), "submit");
  assert.equal(button?.textContent, "Continue");
  assert.match(html, /The connection isn't encrypted\. Use it on a network you trust\./);

  // Encrypted option omits the default unencrypted notice; explicit notice overrides it.
  const tls = renderSignInPage({ hubName: "Propulsion Lab", encrypted: true });
  assert.doesNotMatch(tls, /isn't encrypted/);
  const customNotice = renderSignInPage({ hubName: "Propulsion Lab", encrypted: true, notice: "Local network only." });
  assert.match(customNotice, /Local network only\./);

  // Omitted or blank hubName falls back cleanly without breaking the heading landmark.
  const blank = parse(renderSignInPage({ hubName: "   " }));
  assert.equal(blank.querySelector("h1")?.textContent, "Shared hub");
  assert.equal(blank.title, "Paperboat");
});

test("long hub names wrap gracefully and pre-auth private hub details are excluded", () => {
  const longName = "VeryLongUnbrokenSharedEngineeringWorkspaceHubName_2026_Propulsion_And_Thermal_Control_Lab";
  const html = renderSignInPage({ hubName: longName });
  assertSelfContained(html);
  const doc = parse(html);
  assert.equal(doc.querySelector("h1")?.textContent, longName);
  const style = doc.querySelector("style")?.textContent ?? "";
  assert.match(style, /h1\{[^}]*overflow-wrap:anywhere/);
  assert.match(style, /\.pb-logo svg\{[^}]*height:24px/);
  assert.match(style, /header\{display:grid;gap:14px\}/);
  assert.match(style, /main\{[^}]*border-radius:16px/);
  assert.match(style, /input\{[^}]*border-radius:8px/);
  assert.match(style, /button,\.go\{[^}]*border-radius:8px/);

  // Extra runtime fields (code, paths, files, other hubs, participants) are never rendered.
  const leaked = renderSignInPage({
    ...({
      code: "secret-dev-code-12345",
      hubPath: "/srv/private/lab",
      files: ["secret-note.md"],
      otherHubs: ["Other Secret Hub"],
      members: ["Grace"],
      participants: ["Linus"],
    } as object),
    hubName: "Shared Lab",
  });
  assert.doesNotMatch(leaked, /secret-dev-code-12345|\/srv\/private\/lab|secret-note\.md|Other Secret Hub|Grace|Linus/);
});

test("error states set ARIA semantics, move autofocus cleanly, preserve displayName, and never echo code", () => {
  const wrongCode = renderSignInPage({
    hubName: "Propulsion Lab",
    displayName: "Ada",
    codeError: "That isn't the code of this hub. Look in the terminal again, and try again in 1 second.",
  });
  assert.match(wrongCode, /That isn't the code of this hub\. Look in the terminal again, and try again in 1 second\./);
  assert.match(wrongCode, /name="name"[^>]* value="Ada"/);
  const d1 = parse(wrongCode);
  const code1 = d1.querySelector("input#code")!;
  const name1 = d1.querySelector("input#name")!;
  assert.equal(code1.getAttribute("aria-invalid"), "true");
  assert.equal(code1.getAttribute("aria-describedby"), "code-why");
  assert.equal(code1.hasAttribute("autofocus"), true);
  assert.equal(code1.hasAttribute("value"), false);
  assert.equal(d1.querySelector("#code-why")?.getAttribute("role"), "alert");
  assert.equal(name1.getAttribute("value"), "Ada");
  assert.equal(name1.getAttribute("aria-invalid"), null);
  assert.equal(name1.hasAttribute("autofocus"), false);

  const missingName = renderSignInPage({
    hubName: "Propulsion Lab",
    nameError: "Type your name too.",
  });
  const d2 = parse(missingName);
  assert.equal(d2.querySelector("input#code")!.hasAttribute("autofocus"), false);
  assert.equal(d2.querySelector("input#code")!.getAttribute("aria-invalid"), null);
  const name2 = d2.querySelector("input#name")!;
  assert.equal(name2.hasAttribute("autofocus"), true);
  assert.equal(name2.getAttribute("aria-invalid"), "true");
  assert.equal(name2.getAttribute("aria-describedby"), "name-why");
  assert.equal(d2.querySelector("#name-why")?.getAttribute("role"), "alert");
  assert.equal(d2.querySelector("#name-why")?.textContent, "Type your name too.");

  // Both errors: both fields marked invalid, only the first field (#code) has autofocus.
  const both = renderSignInPage({
    hubName: "Propulsion Lab",
    codeError: "Wrong code.",
    nameError: "Type your name too.",
  });
  const d3 = parse(both);
  assert.equal(d3.querySelectorAll("[autofocus]").length, 1);
  assert.equal(d3.querySelector("[autofocus]")?.id, "code");
  assert.equal(d3.querySelector("input#code")!.getAttribute("aria-invalid"), "true");
  assert.equal(d3.querySelector("input#name")!.getAttribute("aria-invalid"), "true");
});

test("next/returnTo is hidden-only, never visible or in <title>, and rejects unsafe redirect targets", () => {
  const target = "/?open=flows/secret-motor.psf&view=board";
  const withNext = renderSignInPage({ hubName: "Propulsion Lab", next: target });
  assertSelfContained(withNext);
  const doc = parse(withNext);
  const hidden = doc.querySelector('form input[type="hidden"]');
  assert.ok(hidden);
  assert.equal(hidden.getAttribute("name"), "next");
  assert.equal(hidden.getAttribute("value"), target);
  assert.ok(!doc.title.includes("secret-motor.psf"), "next target never appears in <title>");
  assert.ok(!(doc.body.textContent ?? "").includes("secret-motor.psf"), "next target never appears visibly");

  // returnTo alias and custom returnField + query-bearing action
  const withReturnTo = renderSignInPage({
    hubName: "Propulsion Lab",
    action: "/share/sign-in?src=link",
    returnTo: "/reader/?page=pump",
    returnField: "return_to",
  });
  const doc2 = parse(withReturnTo);
  assert.equal(doc2.querySelector("form")?.getAttribute("action"), "/share/sign-in?src=link");
  assert.equal(doc2.querySelector('input[type="hidden"]')?.getAttribute("name"), "return_to");
  assert.equal(doc2.querySelector('input[type="hidden"]')?.getAttribute("value"), "/reader/?page=pump");
  assert.ok(!(doc2.body.textContent ?? "").includes("pump"));

  for (const bad of [
    "https://evil.example/steal",
    "http://evil.example/",
    "//evil.example/path",
    "/\\evil.example",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "relative/path",
    "/ok\r\ninjected",
    "/ok\u0000null",
  ]) {
    assert.throws(() => renderSignInPage({ next: bad }), RangeError, `next: ${bad}`);
    assert.throws(() => renderSignInPage({ returnTo: bad }), RangeError, `returnTo: ${bad}`);
    assert.throws(() => renderSignInPage({ action: bad }), RangeError, `action: ${bad}`);
    assert.throws(
      () => renderSignInStatusPage({ message: "Closed", action: { label: "Retry", href: bad } }),
      RangeError,
      `status href: ${bad}`,
    );
  }
  assert.throws(() => renderSignInPage({ next: "/", returnField: "bad name" }), RangeError);
  assert.throws(() => renderSignInPage({ nameMaxLength: 0 }), RangeError);
  assert.throws(() => renderSignInPage({ nameMaxLength: 1.5 }), RangeError);
});

test("all interpolated text and attributes are strictly escaped against HTML, attribute, and placeholder injection", () => {
  const payload = "\"><script>alert(1)</script><img src=x onerror=alert(2)> & 'quote'";
  const html = renderSignInPage({
    hubName: `Hub ${payload} ${SIGN_IN_PLACEHOLDERS.codeError}`,
    title: `Title </title><script>alert(3)</script>`,
    lang: `en" onload="alert(4)`,
    intro: `Intro ${payload}`,
    codeLabel: `Code ${payload}`,
    nameLabel: `Name ${payload}`,
    submitLabel: `Go ${payload}`,
    notice: `Notice ${payload}`,
    displayName: `${payload} ${SIGN_IN_PLACEHOLDERS.hubName}`,
    codeError: `Err ${payload}`,
    nameError: `NameErr ${payload}`,
    next: `/?q=${payload}`,
  });
  assertSelfContained(html);
  const doc = parse(html);
  assert.equal(doc.title, "Title </title><script>alert(3)</script>");
  assert.equal(doc.querySelector("h1")?.textContent, `Hub ${payload} ${SIGN_IN_PLACEHOLDERS.codeError}`);
  assert.equal(doc.querySelector("input#name")?.getAttribute("value"), `${payload} ${SIGN_IN_PLACEHOLDERS.hubName}`);
  assert.equal(doc.querySelector("#code-why")?.textContent, `Err ${payload}`);
  assert.equal(doc.querySelector("#name-why")?.textContent, `NameErr ${payload}`);
  assert.equal(doc.querySelector('input[type="hidden"]')?.getAttribute("value"), `/?q=${payload}`);

  const statusHtml = renderSignInStatusPage({
    hubName: `Hub ${payload}`,
    message: `Unavailable ${payload}`,
    action: { label: `Retry ${payload}`, href: `/?r=${payload}` },
  });
  assertSelfContained(statusHtml);
  const statusDoc = parse(statusHtml);
  assert.equal(statusDoc.querySelector("h1")?.textContent, `Hub ${payload}`);
  assert.equal(statusDoc.querySelector("main > p")?.textContent, `Unavailable ${payload}`);
  assert.equal(statusDoc.querySelector("a.go")?.textContent, `Retry ${payload}`);
  assert.equal(statusDoc.querySelector("a.go")?.getAttribute("href"), `/?r=${payload}`);
});

test("Paperboat Launcher light and dark tokens match src/tokens.css and support auto/light/dark themes", () => {
  const tokens = [
    "--surface-ground",
    "--surface-panel",
    "--surface-raised",
    "--surface-well",
    "--well-shadow",
    "--line",
    "--text",
    "--text-muted",
    "--focus",
    "--accent",
    "--accent-text",
    "--tint",
    "--danger",
    "--danger-text",
    "--shadow-key",
  ];
  const LIGHT = [":root"];
  const DARK = [":root", ':root[data-theme="dark"]'];

  const html = renderSignInPage({ hubName: "Propulsion Lab" });
  const style = parse(html).querySelector("style")?.textContent ?? "";
  const rootBlock = /:root\{([^}]+)\}/.exec(style)?.[1] ?? "";
  const darkBlock = /:root\[data-theme="dark"\]\{([^}]+)\}/.exec(style)?.[1] ?? "";
  const mediaBlock =
    /@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-theme="light"\]\)\{([^}]+)\}\}/.exec(style)?.[1] ?? "";
  assert.ok(rootBlock && darkBlock && mediaBlock, "has light, explicit dark, and prefers-color-scheme dark blocks");
  assert.equal(darkBlock, mediaBlock, "explicit dark and media-query dark stay identical");

  const toMap = (decls: string) =>
    Object.fromEntries(
      decls
        .split(";")
        .filter(Boolean)
        .map((d) => {
          const i = d.indexOf(":");
          return [
            d.slice(0, i).trim(),
            d
              .slice(i + 1)
              .trim()
              .toLowerCase(),
          ];
        }),
    );
  const light = toMap(rootBlock);
  const dark = toMap(darkBlock);

  for (const token of tokens) {
    assert.equal(light[token], resolveToken(token, LIGHT), `light ${token}`);
    assert.equal(dark[token], resolveToken(token, DARK), `dark ${token}`);
  }
  assert.equal(light["--logo"], "#0b0b0c");
  assert.equal(dark["--logo"], "#f4f4f5");
  assert.match(style, /:focus-visible,input\[aria-invalid="true"\]:focus-visible\{outline:2px solid var\(--focus\)/);

  assert.equal(parse(renderSignInPage({ theme: "light" })).documentElement.getAttribute("data-theme"), "light");
  assert.equal(parse(renderSignInPage({ theme: "dark" })).documentElement.getAttribute("data-theme"), "dark");
  assert.equal(parse(renderSignInPage({ theme: "auto" })).documentElement.getAttribute("data-theme"), null);
});

test("renderSignInTemplate emits all placeholders cleanly and status page works with or without hubName", () => {
  const tpl = renderSignInTemplate({ submitLabel: "Continue" });
  assert.equal(tpl.csp, SIGN_IN_CSP);
  assert.deepEqual(tpl.placeholders, SIGN_IN_PLACEHOLDERS);
  for (const marker of Object.values(SIGN_IN_PLACEHOLDERS)) assert.ok(tpl.html.includes(marker), marker);
  assertSelfContained(tpl.html);

  const closedWithHub = renderSignInStatusPage({
    hubName: "Propulsion Lab",
    message: "The hub isn't open on the computer that shares it. Ask for it to be opened there.",
    action: { label: "Try again", href: "/" },
  });
  assertSelfContained(closedWithHub);
  const doc1 = parse(closedWithHub);
  assert.equal(doc1.querySelector("h1")?.textContent, "Propulsion Lab");
  assert.equal(doc1.querySelector("a.go")?.getAttribute("href"), "/");
  assert.equal(doc1.querySelector("a.go")?.textContent, "Try again");

  const closedBare = renderSignInStatusPage({ message: "Temporarily unavailable." });
  assertSelfContained(closedBare);
  const doc2 = parse(closedBare);
  assert.equal(doc2.querySelector("h1"), null);
  assert.equal(doc2.querySelector("main")?.getAttribute("aria-label"), "Paperboat");
  assert.equal(doc2.querySelector("a.go"), null);
});

test("HTTP helpers send security headers, status codes, retry-after, and never set cookies", async () => {
  const h = signInHeaders({ retryAfter: 1.2 });
  assert.equal(h["content-type"], "text/html; charset=utf-8");
  assert.equal(h["cache-control"], "no-store");
  assert.equal(h["content-security-policy"], SIGN_IN_CSP);
  assert.equal(h["x-content-type-options"], "nosniff");
  assert.equal(h["referrer-policy"], "no-referrer");
  assert.equal(h["retry-after"], "2");
  assert.equal(signInHeaders({ retryAfter: 0 })["retry-after"], undefined);

  const server = http.createServer((req, res) => {
    if (req.url === "/closed") {
      sendSignInStatusPage(res, {
        hubName: "Propulsion Lab",
        message: "Hub closed.",
        action: { label: "Try again", href: "/" },
      });
      return;
    }
    if (req.url === "/slow") {
      sendSignInPage(res, {
        status: 429,
        retryAfter: 5,
        hubName: "Propulsion Lab",
        displayName: "Ada",
        codeError: "Too many wrong codes.",
      });
      return;
    }
    sendSignInPage(res, { hubName: "Propulsion Lab", next: "/?open=motor.psf" });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  try {
    const r1 = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(r1.status, 401);
    assert.equal(r1.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(r1.headers.get("cache-control"), "no-store");
    assert.equal(r1.headers.get("content-security-policy"), SIGN_IN_CSP);
    assert.equal(r1.headers.get("set-cookie"), null);
    assert.equal(r1.headers.get("retry-after"), null);
    const body1 = await r1.text();
    assertSelfContained(body1);
    assert.match(body1, /Propulsion Lab/);

    const r2 = await fetch(`http://127.0.0.1:${port}/slow`);
    assert.equal(r2.status, 429);
    assert.equal(r2.headers.get("retry-after"), "5");
    assert.match(await r2.text(), /Too many wrong codes\./);

    const r3 = await fetch(`http://127.0.0.1:${port}/closed`);
    assert.equal(r3.status, 503);
    assert.match(await r3.text(), /Hub closed\./);
  } finally {
    server.close();
  }
});

test("assetsDir override and real unbundled Node ESM import from node_modules/@paperboatlab/ui", async () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.deepEqual(pkg.exports["./sign-in-server"], {
    types: "./src/sign-in-server.d.ts",
    default: "./src/sign-in-server.js",
  });

  // Simulate an installed/packed layout inside node_modules/ (where Node never strips TS types).
  fs.mkdirSync("node_modules/.cache", { recursive: true });
  const base = fs.mkdtempSync(path.resolve("node_modules/.cache/sign-in-nm-"));
  try {
    const kit = path.join(base, "node_modules/@paperboatlab/ui");
    const dist = path.join(base, "dist");
    fs.mkdirSync(path.join(kit, "src"), { recursive: true });
    fs.mkdirSync(path.join(dist, "fonts"), { recursive: true });
    fs.mkdirSync(path.join(dist, "marks/paperboat"), { recursive: true });
    fs.writeFileSync(
      path.join(kit, "package.json"),
      JSON.stringify({
        name: "@paperboatlab/ui",
        type: "module",
        exports: { "./sign-in-server": { types: "./src/sign-in-server.d.ts", default: "./src/sign-in-server.js" } },
      }),
    );
    fs.copyFileSync("src/sign-in-server.js", path.join(kit, "src/sign-in-server.js"));
    fs.copyFileSync("src/page-look.js", path.join(kit, "src/page-look.js"));
    fs.writeFileSync(path.join(dist, "fonts/schibsted-grotesk-ABC123.woff2"), Buffer.from("wOF2grotesk"));
    fs.writeFileSync(path.join(dist, "fonts/ibm-plex-mono-500-DEF456.woff2"), Buffer.from("wOF2mono"));
    fs.writeFileSync(
      path.join(dist, "marks/paperboat/horizontal.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Paperboat</title></svg>',
    );

    const mod = await import(pathToFileURL(path.join(kit, "src/sign-in-server.js")).href);
    assert.deepEqual(
      Object.keys(mod).sort(),
      [
        "SIGN_IN_CSP",
        "SIGN_IN_PATH",
        "SIGN_IN_PLACEHOLDERS",
        "renderSignInPage",
        "renderSignInStatusPage",
        "renderSignInTemplate",
        "sendSignInPage",
        "sendSignInStatusPage",
        "signInHeaders",
      ].sort(),
    );

    // Stripped kit without assetsDir renders valid self-contained HTML with clean text wordmark fallback.
    const noAssets = mod.renderSignInPage({ hubName: "Home" });
    assertSelfContained(noAssets);
    assert.equal(parse(noAssets).querySelector(".pb-logo-fallback")?.textContent, "paperboat");

    // With assetsDir pointing at built dist/, hashed fonts and horizontal.svg are inlined.
    const built = mod.renderSignInPage({ hubName: "Home", assetsDir: dist });
    assertSelfContained(built);
    assert.ok(built.includes(Buffer.from("wOF2grotesk").toString("base64")));
    assert.ok(built.includes(Buffer.from("wOF2mono").toString("base64")));
    assert.ok(built.includes('viewBox="0 0 10 10"'));

    // Bare specifier import("@paperboatlab/ui/sign-in-server") in a fresh Node subprocess.
    const out = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        'import { renderSignInPage } from "@paperboatlab/ui/sign-in-server"; process.stdout.write(renderSignInPage({ hubName: "Shared Lab" }));',
      ],
      { cwd: base, encoding: "utf8" },
    );
    assert.ok(out.startsWith("<!doctype html>\n"));
    assert.match(out, /data-app="paperboat"/);
    assert.match(out, /Shared Lab/);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
