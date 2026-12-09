import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { marksSvg } from "../src/annotate/marks.ts";

// The marks take the screenshot's app and theme, never the page's, in Chromium: a page that is Simplicial, light and
// then dark, shows Julix's and Malachite's marks in their own accents in each theme (tokens.css's own
// `:root[data-app] .theme-light` rule outranks a plain `.pb-marks[data-app]`; annotate.css's must outrank it), and
// the SVG marks paint from the tokens. Skipped where no Chromium is installed.
const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"].find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);

test("the marks take the screenshot's app and theme, whatever the page's", {
  skip: !browser && "no Chromium",
  timeout: 60_000,
}, async () => {
  mkdirSync("node_modules/.cache", { recursive: true });
  const dir = mkdtempSync(resolve("node_modules/.cache/annotate-"));
  const chrome = spawn(
    browser!,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(dir, "profile")}`,
      "--no-first-run",
      "--no-sandbox",
      "about:blank",
    ],
    { stdio: "ignore", detached: true },
  );
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let ws: WebSocket | undefined;
  try {
    const css = (f: string) => `<link rel="stylesheet" href="${pathToFileURL(resolve("src", f)).href}">`;
    const probe = (id: string, app?: string, theme?: string) =>
      `<span id="${id}" class="pb-marks mark${theme ? ` theme-${theme}` : ""}"${app ? ` data-app="${app}"` : ""}>1</span>`;
    writeFileSync(
      join(dir, "page.html"),
      `<!doctype html><html data-app="simplicial" data-theme="light">${css("tokens.css")}${css("annotate/annotate.css")}<body>` +
        probe("jl", "julix") +
        probe("jl-light", "julix", "light") +
        probe("jl-dark", "julix", "dark") +
        probe("ml-dark", "malachite", "dark") +
        probe("page") +
        `<span class="pb-marks" data-app="julix"><span id="tint" class="mark tint">3</span></span>` +
        marksSvg(
          [100, 60],
          [
            { kind: "box", rect: [10, 10, 30, 20], area: true },
            {
              kind: "arrow",
              points: [
                [0, 50],
                [60, 50],
              ],
            },
          ],
          { app: "malachite", theme: "dark" },
        ) +
        "</body></html>",
    );

    let port = "";
    for (let i = 0; i < 300 && !port; i++) {
      await sleep(100);
      const f = join(dir, "profile/DevToolsActivePort");
      if (existsSync(f)) port = readFileSync(f, "utf8").split("\n")[0];
    }
    assert.ok(port, "Chromium started");
    const targets: { type: string; webSocketDebuggerUrl: string }[] = await (
      await fetch(`http://127.0.0.1:${port}/json`)
    ).json();
    const sock = (ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl));
    await new Promise((r) => (sock.onopen = r));
    let id = 0;
    const pending = new Map<number, (v: any) => void>();
    sock.onmessage = (m) => {
      const d = JSON.parse(String(m.data));
      pending.get(d.id)?.(d);
      pending.delete(d.id);
    };
    const send = (method: string, params = {}) =>
      new Promise<any>((r) => {
        pending.set(++id, r);
        sock.send(JSON.stringify({ id, method, params }));
      });
    const ev = async <T>(expression: string): Promise<T> =>
      (await send("Runtime.evaluate", { expression, returnByValue: true })).result.result.value;
    await send("Page.enable");
    await send("Page.navigate", { url: pathToFileURL(join(dir, "page.html")).href });
    for (let i = 0; i < 100 && (await ev("document.readyState")) !== "complete"; i++) await sleep(50);
    // a computed colour as rgb() or rgba(), whether Chromium gives rgb() or color(srgb …) (a color-mix's result)
    const norm = (c: string) => {
      const n = c.match(/[\d.]+/g)!.map(Number),
        k = c.startsWith("color(") ? 255 : 1,
        [r, g, b] = n.slice(0, 3).map((x) => Math.round(x * k));
      return n.length > 3 ? `rgba(${r}, ${g}, ${b}, ${n[3]})` : `rgb(${r}, ${g}, ${b})`;
    };
    const paint = async (sel: string, p: string) =>
      norm(await ev<string>(`getComputedStyle(document.querySelector(${JSON.stringify(sel)})).${p}`));
    const bg = (sel: string) => paint(sel, "backgroundColor");

    const julixLight = "rgb(103, 84, 146)",
      julixDark = "rgb(205, 187, 246)",
      malachiteDark = "rgb(153, 208, 186)";
    assert.equal(await bg("#jl"), julixLight, "Julix's light accent on a light Simplicial page");
    assert.equal(await bg("#jl-light"), julixLight);
    assert.equal(await bg("#jl-dark"), julixDark, "a dark Julix shot on a light page");
    assert.equal(await bg("#ml-dark"), malachiteDark);
    assert.equal(await bg("#page"), "rgb(168, 92, 61)", "no app on the scope: the page's");
    assert.equal(await paint("#jl-dark", "color"), "rgb(26, 26, 26)", "text on the dark accent");
    assert.equal(await bg("#tint"), "rgb(223, 220, 226)", "the tint: the accent at --tint over raised grey");
    assert.equal(
      await paint(".mark-box .mark-outline", "stroke"),
      "rgba(153, 208, 186, 0.45)",
      "an area: --accent-select of the scope's accent",
    );
    assert.equal(await paint(".mark-wire", "stroke"), malachiteDark);
    assert.equal(await paint(".mark-wire-casing", "stroke"), "rgb(26, 26, 26)", "the casing: the dark panel");

    await ev(`document.documentElement.dataset.theme = "dark"`);
    assert.equal(await bg("#jl"), julixDark, "the page dark, a scope without a theme follows it");
    assert.equal(await bg("#jl-light"), julixLight, "a light Julix shot on a dark page");
    assert.equal(await bg("#jl-dark"), julixDark);
  } finally {
    ws?.close();
    try {
      process.kill(-chrome.pid!, "SIGKILL");
    } catch {
      /* gone already */
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
