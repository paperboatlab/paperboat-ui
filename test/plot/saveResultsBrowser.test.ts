// The Save results dialog (test/plot/saveResults.page.tsx): the latest ended run first, what it holds, saved by
// `subset` under the naming rule; another run under a typed path, which asks before writing over a file, with a new
// title. Light and dark; RESULTS_SHOTS=<folder> keeps a screenshot.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Asked = { method: string; route: string; query: Record<string, string>; body?: Record<string, unknown> };

test("Save results: a kept run made a file of the folder by the service", {
  skip: NO_CHROMIUM,
  timeout: 90_000,
}, async () => {
  const c: Chromium = await openChromium("save-results", { width: 700, height: 600 });
  const { ev, send } = c;
  try {
    const url = await c.bundle("test/plot/saveResults.page.tsx", { body: "margin:0;font-family:var(--font-sans)" });
    const chips = "[...document.querySelectorAll('.save-holds .tag')].map((e) => e.textContent)";
    const field = (name: string) => ev<string>(`document.querySelector('.save-results input[name=${name}]').value`);
    const click = async (sel: string, text?: string) => {
      const r = await ev<{ x: number; y: number } | null>(`(() => {
        const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${text ? `e.textContent.trim().startsWith(${JSON.stringify(text)})` : "true"});
        if (!el) return null;
        const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      assert.ok(r, `${sel} ${text ?? ""}`);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
      await c.click(r.x, r.y);
      await sleep(150);
    };
    const type = async (name: string, value: string) => {
      await ev(`(() => {
        const el = document.querySelector('.save-results input[name=${name}]');
        el.focus();
        el.select();
      })()`);
      await send("Input.insertText", { text: value });
      await sleep(100);
    };
    const asked = (route: string) => ev<Asked[]>(`window.saved.asked.filter((a) => a.route === '${route}')`);

    for (const theme of ["light", "dark"]) {
      await c.navigate(`${url}?theme=${theme}`);
      await ev(`document.documentElement.dataset.theme = '${theme}'`);
      assert.ok(await c.until("document.querySelectorAll('.save-holds .tag').length > 0"));
      c.save("RESULTS_SHOTS", `${theme}-save-results`, await c.shot());
    }

    // the latest run that ended, with what it holds
    assert.match(await ev<string>("document.querySelector('.save-results .select-value').textContent"), /the latest$/);
    assert.deepEqual(await ev(chips), ["2 variables", "3 parameters", "setup", "model files", "log", "1 plot"]);
    assert.match(await field("save-as"), /^runs\/DCMotor \d{4}-\d\d-\d\d \d\d-\d\d\.pbr$/);
    assert.equal(await field("title"), "Motor step");
    assert.equal(await field("description"), "J = 0.035");

    // as offered: the service names it, and nothing is asked about a file there or a title unchanged
    await click(".save-results .dialog-actions button", "Save");
    assert.ok(await c.until("window.saved.paths.length === 1"));
    assert.deepEqual(await ev("window.saved.paths[0]"), "runs/DCMotor as-named.pbr");
    assert.deepEqual((await asked("subset"))[0]!.body, {
      app: "articula",
      app_version: "1.2.3",
      source: { spool: "articula", run: "run2.pbr" },
      to: { name: "DCMotor", dir: "runs" },
      saved: "user",
    });
    assert.deepEqual(await asked("head"), []);
    assert.deepEqual(await asked("file"), []);

    // the older run, at a path that has a file, under a new title
    await click("#again");
    assert.ok(await c.until("document.querySelectorAll('.save-holds .tag').length > 0"));
    await click(".save-results .well.select");
    const items = await ev<string[]>("[...document.querySelectorAll('.menu .menu-item')].map((e) => e.textContent)");
    assert.equal(items.length, 2, "the run still going is not offered");
    await click(".menu .menu-item", items[1]!.trim());
    assert.ok(await c.until(`JSON.stringify(${chips}) === JSON.stringify(['1 variable'])`));
    assert.equal(await field("description"), "");
    await type("save-as", "runs/taken.pbr");
    await type("title", "Kept for the report");
    await click(".save-results .dialog-actions button", "Save");
    assert.ok(await c.until("document.querySelector('.save-said').textContent.includes('is there already')"));
    assert.equal((await asked("subset")).length, 1, "nothing written over yet");
    await click(".save-results .dialog-actions button", "Replace");
    assert.ok(await c.until("window.saved.paths.length === 2"));
    const second = (await asked("subset"))[1]!.body!;
    assert.deepEqual([second.source, second.to], [{ spool: "articula", run: "run1.pbr" }, { path: "runs/taken.pbr" }]);
    const patch = (await asked("file"))[0]!;
    assert.deepEqual(
      [patch.method, patch.query.path, patch.body],
      [
        "PATCH",
        "runs/taken.pbr",
        { app: "articula", app_version: "1.2.3", title: "Kept for the report", description: "" },
      ],
    );
    assert.deepEqual(await ev("window.saved.errors"), []);
  } finally {
    await c.close();
  }
});
