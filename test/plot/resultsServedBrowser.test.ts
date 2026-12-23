// ResultsPlot's ⋯ › Export and Import over a file the pbr service holds (test/plot/resultsServed.page.tsx): Results, CSV
// and MAT are the service's, saved where the save dialog says, and Import sends the file to the service, which writes
// the .pbr beside the one shown under a name it picks, or into its runs folder when no file is shown. An earlier
// service is asked for neither.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Asked = { method: string; route: string; query: Record<string, string>; body?: string };

test("ResultsPlot: a file the pbr service holds is exported and imported into by the service", {
  skip: NO_CHROMIUM,
  timeout: 90_000,
}, async () => {
  const c: Chromium = await openChromium("results-served", { width: 1000, height: 700 });
  const { ev, send } = c;
  try {
    await send("Page.setInterceptFileChooserDialog", { enabled: true });
    await c.navigate(await c.bundle("test/plot/resultsServed.page.tsx", { body: "margin:0" }));
    assert.ok(await c.until("window.served && document.querySelector('.pb-results canvas')"));
    await sleep(500);
    const clickOn = async (sel: string, text?: string) => {
      const r = await ev<{ x: number; y: number } | null>(`(() => {
        const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${text ? `e.textContent.trim() === ${JSON.stringify(text)}` : "true"});
        if (!el) return null;
        const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      assert.ok(r, `${sel} ${text ?? ""}`);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
      await c.click(r.x, r.y);
      await sleep(150);
    };
    const menu = async (item: string) => {
      await clickOn(".pb-results-bar .menu-key button");
      await clickOn(".menu .menu-item > span:first-child", item);
    };
    const exported = async (item: string, path: string, as: string, asks: Record<string, string>) => {
      const before = await ev<number>("window.served.saved.length");
      await menu(item);
      assert.ok(await c.until(`window.served.saved.length > ${before}`), `${item} saved`);
      assert.deepEqual(await ev(`window.served.saved[${before}]`), { path, text: `the service's ${as}` });
      const asked = await ev<Asked[]>("window.served.asked.filter((a) => a.route === 'export')");
      const { path: of, as: asAsked, signals, ...range } = asked.at(-1)!.query;
      assert.deepEqual({ of, as: asAsked, signals, ...range }, { of: "runs/step.pbr", as, signals: "x", ...asks });
    };

    await exported("Results (.pbr), visible range…", "/home/demo/step-detail.pbr", "pbr", { from: "0", to: "1" });
    await exported("Results (.pbr), all…", "/home/demo/step.pbr", "pbr", {});
    await exported("CSV, visible range", "/home/demo/step.csv", "csv", { from: "0", to: "1" });
    await exported("CSV, all", "/home/demo/step.csv", "csv", {});
    await exported("MAT…", "/home/demo/step.mat", "mat", {});

    await menu("CSV…");
    await ev(`(() => {
      const input = document.querySelector("input[type=file]");
      const dt = new DataTransfer();
      dt.items.add(new File(["t,y\\n0,1\\n"], "motor.csv"));
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    assert.ok(await c.until("window.served.imported.length === 1"), "imported");
    assert.deepEqual(await ev("window.served.imported[0]"), {
      path: "runs/motor 2026-01-02 03-04.pbr",
      where: "http://pbr.test/pbr/0?",
    });
    const sent = await ev<Asked[]>("window.served.asked.filter((a) => a.route === 'import')");
    assert.deepEqual(sent, [
      {
        method: "POST",
        route: "import",
        query: { as: "csv", name: "motor", dir: "runs", title: "motor" },
        body: "t,y\n0,1\n",
      },
    ]);
    assert.deepEqual(await ev("window.served.errors"), []);

    // An earlier service: no subset of its file and no import, and CSV is written from the samples here.
    const page = await c.bundle("test/plot/resultsServed.page.tsx", { body: "margin:0" });
    await c.navigate("about:blank");
    await c.navigate(`${page}#older`);
    assert.ok(await c.until("window.served && document.querySelector('.pb-results canvas')"));
    await sleep(500);
    await clickOn(".pb-results-bar .menu-key button");
    const off = await ev<string[]>(
      "[...document.querySelectorAll('.menu .menu-item[aria-disabled=\"true\"]')].map((e) => e.textContent)",
    );
    assert.deepEqual(
      off,
      ["Results (.pbr), visible range…", "Results (.pbr), all…", "CSV…", "MAT (dsres)…"].map(
        (item) => `${item}needs Paperboat 0.15`,
      ),
    );
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(150);
    await menu("CSV, all");
    assert.ok(await c.until("window.served.saved.length === 1"), "CSV saved");
    assert.match(await ev<string>("window.served.saved[0].text"), /^t \(s\),Speed \(rad\/s\)\n0,0\n/);
    assert.deepEqual(await ev("window.served.asked.filter((a) => a.route === 'export' || a.route === 'import')"), []);

    // A live run and no file: Import goes to the app's own service, which puts the file in its runs folder.
    await c.navigate("about:blank");
    await c.navigate(`${page}#bare`);
    assert.ok(await c.until("window.served && !!document.querySelector('.pb-results canvas')"));
    await sleep(500);
    await clickOn('.pb-results-bar button[aria-label="More"]'); // a live run's bar has the trigger's menu too
    await clickOn(".menu .menu-item > span:first-child", "CSV…");
    await ev(`(() => {
      const input = document.querySelector("input[type=file]");
      const dt = new DataTransfer();
      dt.items.add(new File(["t,y\\n0,1\\n"], "bench.csv"));
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    assert.ok(await c.until("window.served.imported.length === 1"), "imported with no file shown");
    assert.equal(await ev("window.served.imported[0].path"), "runs/bench 2026-01-02 03-04.pbr");
    const query = "window.served.asked.find((a) => a.route === 'import').query";
    assert.deepEqual(await ev(query), { as: "csv", name: "bench", title: "bench" });
  } finally {
    await c.close();
  }
});
