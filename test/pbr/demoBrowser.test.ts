// demo/pbr.tsx over a real paperboatd (paperboat-ui#367), light and dark: a folder's results file drawn from the service,
// its Edited chip and Undo, Export, Import and Save results, through pbrRelay. Set PAPERBOATD to a built paperboatd
// (its paperboat-pbr beside it) to run it; the daemon gets its own home, runtime folder and data, in a temporary
// folder. RESULTS_SHOTS=<folder> keeps screenshots.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { eventUpgrade, pbrRelay } from "../../src/app-server.js";
import { pbrClient } from "../../src/pbr/client.ts";
import { createResults } from "../../src/results/resultsRemote.ts";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

const DAEMON = process.env.PAPERBOATD;
const TYPES: Record<string, string> = { html: "text/html", js: "text/javascript", css: "text/css" };

/** The environment of a paperboatd that touches nothing of the person's: every folder it uses is in `dir`. */
function apart(dir: string): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(PAPERBOAT|XDG)_/.test(k)));
  const at = (name: string) => {
    mkdirSync(join(dir, name), { recursive: true, mode: 0o700 });
    return join(dir, name);
  };
  return {
    ...env,
    HOME: at("home"),
    PAPERBOAT_HOME: at("paperboat"),
    PAPERBOAT_RUNTIME_DIR: at("run"),
    XDG_RUNTIME_DIR: at("xdg"),
    XDG_CONFIG_HOME: at("config"),
    XDG_DATA_HOME: at("data"),
    XDG_STATE_HOME: at("state"),
    XDG_CACHE_HOME: at("cache"),
    PAPERBOAT_BACKENDS: "native",
  };
}

test("the demo's pbr page over a real paperboatd, light and dark", {
  skip: NO_CHROMIUM || (!DAEMON && "no paperboatd (set PAPERBOATD)"),
  timeout: 180_000,
}, async () => {
  // a short path: a Unix socket's name has little room
  const dir = mkdtempSync(join(os.tmpdir(), "pbd-"));
  const env = apart(dir);
  const hub = join(dir, "hub");
  const downloads = join(dir, "downloads");
  mkdirSync(hub);
  mkdirSync(downloads);
  const socket = join(env.PAPERBOAT_RUNTIME_DIR!, "pbr.sock");
  const daemon = spawn(DAEMON!, ["--idle-exit", "0"], { env, stdio: "ignore" });
  let c: Chromium | undefined;
  let server: http.Server | undefined;
  try {
    for (let i = 0; i < 200 && !existsSync(socket); i++) await sleep(100);
    assert.ok(existsSync(socket), "paperboatd serves pbr.sock");

    c = await openChromium("pbr-demo", { width: 1100, height: 760 });
    const { ev, send } = c;
    await c.bundle("demo/pbr.tsx", { body: "margin:0" });
    const relay = pbrRelay(null, { folder: () => hub, spool: "demo", socket, env });
    const handle = (req: http.IncomingMessage, res: http.ServerResponse) => {
      if (relay(req, res)) return;
      const file = join(c!.dir, basename(new URL(req.url!, "http://demo").pathname));
      if (!existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
      res.writeHead(200, {
        "content-type": TYPES[file.slice(file.lastIndexOf(".") + 1)] ?? "application/octet-stream",
      });
      res.end(readFileSync(file));
    };
    server = http.createServer(handle).on("upgrade", (req, socket, head) => eventUpgrade(req, socket, head, handle));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const client = pbrClient({ base: `${base}/__paperboat/pbr` });

    /** A run of a motor's speed, written through the service: into the folder, or among the app's kept runs. */
    const written = async (where: { name: string; dir?: string; spool?: string; keep?: number }) => {
      const w = await createResults(
        {
          ...where,
          manifest: {
            origin: { app: "demo" },
            title: "Motor step",
            results: {
              table: [{ id: "main", kind: "variable" }],
              signal: [{ id: "w", table: "main", name: "Motor speed", unit: "rad/s" }],
            },
          },
        },
        { client },
      );
      const t = await w.table("main", ["t", "w"]);
      for (let i = 0; i <= 200; i++) await t.row([i / 100, 100 * (1 - Math.exp(-i / 30))]);
      await w.finish();
      return w.path;
    };

    await send("Page.setInterceptFileChooserDialog", { enabled: true });
    await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
    const at = (sel: string, text?: string) =>
      ev<{ x: number; y: number } | null>(`(() => {
        const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${text ? `e.textContent.trim().startsWith(${JSON.stringify(text)})` : "true"});
        if (!el) return null;
        const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
    const press = async (sel: string, text?: string) => {
      const r = await at(sel, text);
      assert.ok(r, `${sel} ${text ?? ""}`);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
      await c!.click(r.x, r.y);
      await sleep(200);
    };
    const menu = async (item: string) => {
      await press('.pb-results-bar button[aria-label="More"]');
      await press(".menu .menu-item > span:first-child", item);
    };
    const said = () => ev<string>("document.querySelector('[role=status]').textContent");

    await written({ name: "Kept", spool: "demo", keep: 10 });
    for (const theme of ["light", "dark"]) {
      const path = await written({ name: `step ${theme}`, dir: "runs" });
      await client.edit(path, {
        app: "demo",
        app_version: "1",
        note: "a spike put in, to take out again",
        ops: [{ op: "set", table: "main", column: "w", rows: [100], values: [160] }],
      });

      await c.navigate("about:blank");
      await c.navigate(`${base}/page.html?theme=${theme}&file=${encodeURIComponent(path)}`);
      assert.ok(await c.until("!!document.querySelector('.pb-results canvas')", 100), `${theme}: drawn`);
      assert.ok(await c.until("!!document.querySelector('.pb-results-bar .pb-edited')", 100), `${theme}: edited`);
      await c.settle();
      await press(".pb-results-bar .pb-edited");
      assert.ok(await c.until("document.querySelectorAll('.pb-edits li').length === 1", 100), `${theme}: its mark`);
      c.save("RESULTS_SHOTS", `${theme}-demo-edited`, await c.shot());
      await press(".pb-edits li button");
      assert.ok(await c.until("!document.querySelector('.pb-edited')", 100), `${theme}: undone`);
      assert.equal((await client.head(path)).edited, false);

      await menu("Results (.pbr), all…");
      const exported = () => readdirSync(downloads).filter((n) => n.endsWith(".pbr"));
      for (let i = 0; i < 100 && !exported().length; i++) await sleep(100);
      assert.equal(exported().length, 1, `${theme}: exported`);
      assert.equal(readFileSync(join(downloads, exported()[0])).subarray(0, 2).toString(), "PK");
      rmSync(join(downloads, exported()[0]));

      await menu("CSV…");
      await ev(`(() => {
        const input = document.querySelector("input[type=file]");
        const dt = new DataTransfer();
        dt.items.add(new File(["t,y\\n0,1\\n1,2\\n"], "bench ${theme}.csv"));
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
      assert.ok(await c.until("document.querySelector('[role=status]').textContent.startsWith('Imported')", 100));
      const imported = (await said()).slice("Imported ".length);
      assert.match(imported, new RegExp(`^runs/bench-${theme} .*\\.pbr$`));
      assert.equal((await client.head(imported)).title, `bench ${theme}`);

      await press(".save-key");
      assert.ok(await c.until("document.querySelectorAll('.save-holds .tag').length > 0", 100), `${theme}: a kept run`);
      c.save("RESULTS_SHOTS", `${theme}-demo-save`, await c.shot());
      await press(".save-results .dialog-actions button", "Save");
      assert.ok(await c.until("document.querySelector('[role=status]').textContent.startsWith('Saved')", 100));
      const saved = (await said()).slice("Saved ".length);
      assert.equal((await client.head(saved)).origin.saved, "user");
      assert.ok(await c.until("!document.querySelector('.save-results')", 100), "the dialog closed");
    }
  } finally {
    await c?.close();
    server?.closeAllConnections();
    server?.close();
    daemon.kill();
    if (daemon.exitCode === null && daemon.signalCode === null) await once(daemon, "exit");
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
