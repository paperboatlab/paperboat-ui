// The browser tests' harness (test/browser.ts): where it looks for a Chromium, the keys it presses for a command, where
// it says an element is, and what its waits do when the page moves under them.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { chromiumCandidates, CTRL, META, MOD, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

test("a Mac's Chrome and Chromium are found in /Applications, after CHROME and the path (paperboat-ui#245)", () => {
  const mac = chromiumCandidates("darwin", "/my/chrome");
  assert.equal(mac[0], "/my/chrome", "CHROME first");
  assert.ok(mac.includes("google-chrome"), "the path's names too");
  assert.ok(mac.includes("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));
  assert.ok(mac.includes("/Applications/Chromium.app/Contents/MacOS/Chromium"));
  assert.ok(!chromiumCandidates("linux", undefined).some((b) => b?.startsWith("/Applications/")), "only on a Mac");
});

test("a command is pressed with ⌘ on a Mac and Ctrl elsewhere", () => {
  assert.equal(MOD, process.platform === "darwin" ? META : CTRL);
});

test("an element's middle is told once it shows and stands still, not where it was first drawn", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("harness-middle", { width: 400, height: 300 });
  try {
    // as a canvas draws a block: hidden at one place, then at its own, then shown; and here a slide at the end
    const page = `<style>
        body { margin: 0; }
        b { position: absolute; left: 10px; top: 10px; width: 40px; height: 20px; visibility: hidden; }
        b.there { left: 100px; top: 60px; }
        b.shown { visibility: visible; }
        b.slid { translate: 50px 0; transition: translate 200ms linear; }
      </style><b></b><script>
        const later = (ms, name) => setTimeout(() => document.querySelector("b").classList.add(name), ms);
        later(150, "there"), later(300, "shown"), later(300, "slid");
      </script>`;
    await chrome.navigate(`data:text/html,${encodeURIComponent(page)}`);
    assert.deepEqual(await chrome.middle(`document.querySelector("b")`), [170, 70]);
  } finally {
    await chrome.close();
  }
});

test("a wait whose page moves itself on asks the page that came; any other error still fails", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("harness-moved", { width: 400, height: 300 });
  try {
    const [here, there] = ["here", "there"].map((name) => {
      writeFileSync(join(chrome.dir, `${name}.html`), name === "there" ? "<b>there</b>" : "here");
      return pathToFileURL(join(chrome.dir, `${name}.html`)).href;
    });
    // each question itself sends the page on, so it is unanswered when the page goes
    const moveOn = `(window.moving ||= (location.assign(${JSON.stringify(there)}), true))`;
    await chrome.navigate(here);
    assert.ok(await chrome.until(`document.querySelector("b") ? true : (${moveOn}, new Promise(() => {}))`));
    await chrome.navigate(here);
    await chrome.middle(`document.querySelector("b") ?? (${moveOn}, null)`);
    await assert.rejects(chrome.until("nobody()"), /nobody is not defined/);
    // and a page that never stands still
    await assert.rejects(chrome.until("new Promise(() => location.reload())"), /navigated or closed/);
  } finally {
    await chrome.close();
  }
});

/** The processes whose command line names a folder: a browser's all do, its profile's. */
const naming = (dir: string) =>
  spawnSync("ps", ["-A", "-ww", "-o", "pid=,args="], { encoding: "utf8", maxBuffer: 1 << 26 })
    .stdout.split("\n")
    .filter((line) => line.includes(dir))
    .map((line) => Number.parseInt(line, 10));

// A run ended from outside reaches no `finally` and no `after`. A memory cap's SIGKILL takes the runner or a test
// file's own process
for (const killed of ["the runner", "a test file's process"])
  test(`a browser goes with its run: ${killed} killed with SIGKILL`, {
    skip: NO_CHROMIUM,
    timeout: 90_000,
  }, async () => {
    mkdirSync("node_modules/.cache", { recursive: true });
    const scratch = mkdtempSync(resolve("node_modules/.cache/harness-killed-"));
    const told = join(scratch, "held.json");
    // a run of its own, not a part of this one
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    const runner = spawn(process.execPath, ["--test", "test/fixtures/heldBrowser.ts"], {
      env: { ...env, HELD: told },
      stdio: "ignore",
    });
    let held: { pid: number; dir: string } | undefined;
    try {
      for (let i = 0; i < 300 && !existsSync(told); i++) await sleep(100);
      held = JSON.parse(readFileSync(told, "utf8")) as { pid: number; dir: string };
      assert.ok(naming(held.dir).length, "its browser runs");
      process.kill(killed === "the runner" ? (runner.pid as number) : held.pid, "SIGKILL");
      for (let i = 0; i < 100 && naming(held.dir).length; i++) await sleep(100);
      assert.deepEqual(naming(held.dir), [], "no process of the browser stays");
    } finally {
      runner.kill("SIGKILL");
      for (const pid of held ? [held.pid, ...naming(held.dir)] : [])
        try {
          process.kill(pid, "SIGKILL");
        } catch {
          /* gone already */
        }
      await sleep(300);
      for (const dir of [scratch, held?.dir])
        if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });
