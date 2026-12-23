// ResultsPlot's ⋯ › Export and Import over a file the pbr service holds (test/plot/resultsServed.page.tsx): Results, CSV
// and MAT are the service's, saved where the save dialog says, and Import sends the file to the service, which writes
// the .pbr beside the one shown, over none that is there.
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
      path: "runs/motor (2).pbr",
      where: "http://pbr.test/pbr/0?",
    });
    const sent = await ev<Asked[]>("window.served.asked.filter((a) => a.route === 'import')");
    assert.deepEqual(sent, [
      {
        method: "POST",
        route: "import",
        query: { as: "csv", target: "runs/motor (2).pbr", title: "motor" },
        body: "t,y\n0,1\n",
      },
    ]);
    assert.deepEqual(await ev("window.served.errors"), []);
  } finally {
    await c.close();
  }
});
