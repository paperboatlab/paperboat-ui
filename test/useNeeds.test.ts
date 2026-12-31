// Installing what a file needs (paperboat-ui#221), the same in every app: refusedWork's words (Articula's, Simplicial's
// and Malachite's tests, kept), keepWork, and useNeeds over a stand-in check and install, driven in jsdom: rows per
// key, the install loop's words on each row, the kept refusal, recheck, hide and drop.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { keepWork, planChanges, refusedWork, type NeedRow } from "../src/packages/needs.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/use-needs-test.mjs");
await build({
  stdin: {
    contents: 'export { NeedsNotice, useNeeds } from "./src/packages/index.ts";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const { NeedsNotice, useNeeds } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const row = (more: Partial<NeedRow>): NeedRow => ({
  kind: "toolkit",
  name: "control",
  range: "^0.3.1",
  state: "missing",
  have: null,
  from: null,
  install: null,
  ...more,
});
const control = { package: "control", version: "0.3.1", update: false };

test("refusedWork: the resolver's reason between the mockup's words, not the CLI's own lead-in again", () => {
  // Articula's and Simplicial's: the reason on the lead-in's line
  assert.equal(
    refusedWork(
      "ibpsa",
      "paperboat: ibpsa can't be installed: IBPSA 3.0.1 needs Modelica 4.1\nyou have 4.0.0 (loose)\nmore\n",
    ).text,
    "can't be installed · IBPSA 3.0.1 needs Modelica 4.1; you have 4.0.0 (loose) · nothing was changed",
  );
  assert.equal(
    refusedWork(
      "control",
      "paperboat: control can't be installed: ControlSystems 1.10 needs Polynomials 4\nyou have 3.2 (from mpc)\nmore\n",
    ).text,
    "can't be installed · ControlSystems 1.10 needs Polynomials 4; you have 3.2 (from mpc) · nothing was changed",
  );
  assert.equal(refusedWork("control", "no network").text, "can't be installed · no network · nothing was changed");
  // Malachite's: what follows "nothing was changed:", as the CLI says a plan's problems
  const why =
    "paperboat: optimization 0.2.0 can't be installed; nothing was changed:\n  ControlSystems 1.10 needs Polynomials 4; you have 3.2 (from mpc)\n";
  assert.deepEqual(refusedWork("optimization", why), {
    state: "failed",
    text: "can't be installed · ControlSystems 1.10 needs Polynomials 4; you have 3.2 (from mpc) · nothing was changed",
    why,
  });
  assert.equal(
    refusedWork("optimization", "paperboat: an update of optimization is running; try again when it is done").text,
    "can't be installed · an update of optimization is running; try again when it is done · nothing was changed",
  );
  // the resolver's refusal (CONFLICT lines after it), said once
  assert.equal(
    refusedWork(
      "control",
      "paperboat: control can't be installed: it conflicts with your packages, or can't be resolved; nothing was changed:\nControlSystems 1.10 needs Polynomials 4\n",
    ).text,
    "can't be installed · ControlSystems 1.10 needs Polynomials 4 · nothing was changed",
  );
  assert.equal(
    refusedWork("control", "paperboat: control 0.3.1 can't be installed; nothing was changed:").text,
    "can't be installed · nothing was changed",
    "no reason given: not an empty one",
  );
  // the steps before it, and a word about an index, are no reason; Details keeps them
  const before =
    "paperboat: index lab is being fetched by another command: using the copy from 2026-12-24T08:10:00Z\nchecking PolynomialRoots against your packages (julia)…\npaperboat: control can't be installed: ControlSystems 1.10 needs Polynomials 4\n";
  assert.deepEqual(refusedWork("control", before), {
    state: "failed",
    text: "can't be installed · ControlSystems 1.10 needs Polynomials 4 · nothing was changed",
    why: before,
  });
});

test("keepWork: an install at work goes on; a refusal stays while unmet; a row's own work wins", () => {
  const working = { state: "working" as const, text: "installing control 0.3.1…" };
  const failed = { state: "failed" as const, text: "can't be installed · x · nothing was changed", why: "x" };
  const was = [
    row({ install: control, work: working }),
    row({ name: "meshop", install: control, work: failed }),
    row({ name: "fem", install: control, work: failed }),
  ];
  const fresh = keepWork(
    [
      row({ install: control }),
      row({ name: "meshop", install: control }),
      row({ name: "fem", state: "ok", have: "1.0.0" }),
    ],
    was,
  );
  assert.deepEqual(
    fresh.map((r) => r.work?.state),
    ["working", "failed", undefined],
  );
  // a check that couldn't be done (its rows' own work, no install offered) is never carried to the next check
  const refused = [row({ work: { state: "failed", text: "couldn't be checked · …" } })];
  assert.equal(keepWork([row({ install: control })], refused)[0].work, undefined);
  assert.equal(keepWork([row({ work: failed })], [row({ install: control, work: working })])[0].work, failed);
});

type Seen = ReturnType<typeof useNeeds>;
async function mount(calls: Record<string, unknown>) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const box: { n: Seen | null } = { n: null };
  function Probe() {
    box.n = useNeeds(calls);
    return box.n!.offer;
  }
  await act(async () => root.render(h(Probe)));
  const n = () => box.n!;
  const rows = (key: string) => n().entries.find((e: { key: string }) => e.key === key)?.rows as NeedRow[] | undefined;
  return { root, n, rows };
}
const settle = (ms = 5) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

test("ask checks a key: its rows held, the notice those not met; a key that has nothing to say has no entry", async () => {
  const { root, n, rows } = await mount({
    check: async (key: string) =>
      key === "none.pss" ? null : [row({ install: control }), row({ name: "meshop", state: "ok", have: "1.0.0" })],
    install: async () => {},
  });
  await act(async () => {
    n().ask("lift.pss", { at: 1 });
    n().ask("none.pss", {});
  });
  await settle();
  assert.equal(rows("lift.pss")?.length, 2);
  assert.ok(n().has("lift.pss"));
  assert.equal(rows("none.pss"), undefined);
  assert.deepEqual(
    n().notices.map((e: { key: string; ctx: unknown }) => [e.key, e.ctx]),
    [["lift.pss", { at: 1 }]],
  );
  await act(async () => root.unmount());
});

test("a screen reader hears a package by its label as its install ends", async () => {
  const root = createRoot(document.getElementById("r")!);
  const draw = (state: "working" | "done") =>
    act(async () =>
      root.render(
        h(NeedsNotice, {
          title: "lift.pss needs Mesh tools.",
          needs: [row({ kind: "package", name: "meshop", label: "Mesh tools", work: { state, text: "" } })],
          onInstall: () => {},
          onHide: () => {},
        }),
      ),
    );
  await draw("working");
  await draw("done");
  assert.equal(document.querySelector('.needs-notice [role="status"]')!.textContent, "Mesh tools: installed");
  await act(async () => root.unmount());
});

test("install: each row's words as it goes, done with what the app says, then `after` once", async () => {
  const said: string[][] = [];
  let release!: () => void;
  const after: string[] = [];
  const { root, n, rows } = await mount({
    check: async () => [
      row({ install: control }),
      row({ name: "meshop", install: { package: "meshop", label: "Mesh tools", version: "1.2.0", update: false } }),
    ],
    install: async (r: NeedRow, w: { line: (l: string) => void; say: (t: string) => void }) => {
      w.line("resolving");
      await new Promise<void>((ok) => {
        release = ok;
      });
      if (r.name === "meshop") return undefined;
      w.say("installed 0.3.1 · loading control…");
      return "installed 0.3.1 · loaded";
    },
    after: (key: string, ctx: unknown) => after.push(`${key} ${JSON.stringify(ctx)}`),
  });
  await act(async () => n().ask("lift.pss", "ctx"));
  await settle();
  let done!: Promise<boolean>;
  await act(async () => {
    done = n().install("lift.pss", rows("lift.pss")!);
  });
  said.push(rows("lift.pss")!.map((r) => r.work?.text ?? ""));
  assert.equal(n().entries[0].rows[0].work.state, "working");
  await act(async () => release());
  await settle();
  said.push(rows("lift.pss")!.map((r) => r.work?.text ?? ""));
  await act(async () => release());
  await settle();
  said.push(rows("lift.pss")!.map((r) => r.work?.text ?? ""));
  assert.equal(await done, true);
  assert.deepEqual(said, [
    ["installing control 0.3.1: resolving", ""],
    ["installed 0.3.1 · loaded", "installing Mesh tools 1.2.0: resolving"],
    ["installed 0.3.1 · loaded", "installed 1.2.0"],
  ]);
  assert.deepEqual(
    rows("lift.pss")!.map((r) => r.work?.state),
    ["done", "done"],
  );
  assert.deepEqual(after, ['lift.pss "ctx"']);
  await act(async () => root.unmount());
});

test("a refusal: refusedWork's words on its row and the rest go on; kept across a check while unmet; nothing after", async () => {
  let met = false;
  const after: string[] = [];
  const { root, n, rows } = await mount({
    check: async () => [row({ ...(met ? { state: "ok", have: "0.3.1" } : { install: control }) })],
    install: async () => {
      throw new Error(
        "paperboat: control can't be installed: ControlSystems 1.10 needs Polynomials 4\nyou have 3.2 (from mpc)",
      );
    },
    after: (key: string) => after.push(key),
  });
  await act(async () => n().ask("lift.pss", undefined));
  await settle();
  let any: boolean | undefined;
  await act(async () => {
    any = await n().install("lift.pss", rows("lift.pss")!);
  });
  assert.equal(any, false);
  assert.deepEqual(after, []);
  const w = rows("lift.pss")![0].work!;
  assert.equal(w.state, "failed");
  assert.equal(
    w.text,
    "can't be installed · ControlSystems 1.10 needs Polynomials 4; you have 3.2 (from mpc) · nothing was changed",
  );
  assert.match(w.why!, /^paperboat: control can't be installed/);
  await act(async () => n().recheck());
  await settle();
  assert.equal(rows("lift.pss")![0].work?.state, "failed", "still unmet: still said");
  met = true;
  await act(async () => n().recheck());
  await settle();
  assert.equal(rows("lift.pss")![0].work, undefined, "met: the refusal goes");
  assert.deepEqual(n().notices, [], "and the notice with it");
  await act(async () => root.unmount());
});

test("an install that returns false installed nothing: the row as it was, nothing after", async () => {
  const after: string[] = [];
  const { root, n, rows } = await mount({
    check: async () => [row({ install: control })],
    install: async () => false,
    after: (k: string) => after.push(k),
  });
  await act(async () => n().ask("hub", undefined));
  await settle();
  let any: boolean | undefined;
  await act(async () => {
    any = await n().install("hub", rows("hub")!);
  });
  assert.equal(any, false);
  assert.equal(rows("hub")![0].work, undefined);
  assert.deepEqual(after, []);
  await act(async () => root.unmount());
});

test("with no `after`, the key is checked again 1.5 s after an install went in", async () => {
  let checks = 0;
  const { root, n, rows } = await mount({
    check: async () => {
      checks++;
      return [row({ install: control })];
    },
    install: async () => {},
  });
  await act(async () => n().ask("lift.pss", undefined));
  await settle();
  await act(async () => {
    await n().install("lift.pss", rows("lift.pss")!);
  });
  assert.equal(checks, 1);
  await settle(1600);
  assert.equal(checks, 2);
  await act(async () => root.unmount());
});

test("recheck leaves a key with an install at work; put holds rows from elsewhere, keeping the work", async () => {
  let checks = 0,
    release!: () => void;
  const { root, n, rows } = await mount({
    check: async () => {
      checks++;
      return [row({ install: control })];
    },
    install: () =>
      new Promise<void>((ok) => {
        release = ok;
      }),
    after: () => {},
  });
  await act(async () => n().ask("hub", "Pump study"));
  await settle();
  let done!: Promise<boolean>;
  await act(async () => {
    done = n().install("hub", rows("hub")!);
  });
  await act(async () => n().recheck());
  await settle();
  assert.equal(checks, 1, "not while it installs");
  await act(async () => n().put("hub", "Pump study", [row({ install: control })]));
  assert.equal(rows("hub")![0].work?.state, "working", "a server's answer meanwhile keeps the work");
  await act(async () => release());
  await act(async () => {
    await done;
  });
  await act(async () => n().recheck());
  await settle();
  assert.equal(checks, 2);
  await act(async () => root.unmount());
});

test("hide lasts across a check until the key is asked again; keep drops the rest, and a late check adds nothing", async () => {
  let wait: (() => void) | null = null;
  const { root, n } = await mount({
    check: async (key: string) => {
      if (key === "slow.pss")
        await new Promise<void>((ok) => {
          wait = ok;
        });
      return [row({ install: control })];
    },
    install: async () => {},
  });
  await act(async () => {
    n().ask("a.pss", undefined);
    n().ask("b.pss", undefined);
  });
  await settle();
  await act(async () => n().hide("a.pss"));
  assert.deepEqual(
    n().notices.map((e: { key: string }) => e.key),
    ["b.pss"],
  );
  await act(async () => n().recheck());
  await settle();
  assert.deepEqual(
    n().notices.map((e: { key: string }) => e.key),
    ["b.pss"],
    "still hidden after a check",
  );
  await act(async () => n().ask("a.pss", undefined));
  await settle();
  assert.deepEqual(
    n()
      .notices.map((e: { key: string }) => e.key)
      .sort(),
    ["a.pss", "b.pss"],
    "asked again: shown again",
  );
  await act(async () => n().ask("slow.pss", undefined));
  await act(async () => n().keep(["b.pss"]));
  assert.deepEqual(
    n().entries.map((e: { key: string }) => e.key),
    ["b.pss"],
  );
  assert.equal(n().has("a.pss"), false);
  await act(async () => wait!());
  await settle();
  assert.deepEqual(
    n().entries.map((e: { key: string }) => e.key),
    ["b.pss"],
    "closed meanwhile: its check is dropped",
  );
  await act(async () => root.unmount());
});

const optimization = { name: "optimization", range: "^0.3.0", from: "0.2.0", to: "0.3.0" };
const simplicial = { app: "simplicial", label: "Simplicial", from: "0.18.0", to: "0.19.0", needed: "0.19.0" };

test("planChanges: the apps updated first, then the packages; nothing where the plan has problems", () => {
  assert.deepEqual(planChanges({ ok: true, updates: [optimization], app_updates: [simplicial] }), {
    rows: [
      ["Simplicial", "0.18.0 → 0.19.0"],
      ["optimization", "0.2.0 → 0.3.0"],
    ],
    apps: ["simplicial"],
  });
  assert.deepEqual(planChanges({ app_updates: [{ ...simplicial, paperboat: "0.22.0" }] }).paperboat, {
    needs: "Simplicial 0.19.0",
    version: "0.22.0",
  });
  for (const plan of [null, "x", {}, { ok: false, updates: [optimization] }])
    assert.deepEqual(planChanges(plan), { rows: [], apps: [] });
});

const pressKey = (words: string) =>
  act(async () => {
    [...document.querySelectorAll<HTMLButtonElement>(".dialog button")]
      .find((b) => b.textContent?.includes(words))!
      .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });

test("an install that updates other things asks once: no changes nothing, yes installs with the apps named", async () => {
  const did: string[] = [];
  const { root, n, rows } = await mount({
    check: async () => [
      row({ install: control }),
      row({ name: "meshop", install: { package: "meshop", version: "1.2.0", update: false } }),
    ],
    plan: async (r: NeedRow) => ({ updates: [optimization], app_updates: r.name === "control" ? [simplicial] : [] }),
    install: async (r: NeedRow, w: { apps: string[] }) => void did.push(`${r.name} after ${w.apps.join()}`),
  });
  await act(async () => n().ask("lift.pss", undefined));
  await settle();
  let done!: Promise<boolean>;
  await act(async () => {
    done = n().install("lift.pss", rows("lift.pss")!);
  });
  await settle();
  const dialog = () => document.querySelector(".dialog")!;
  assert.equal(dialog().querySelector("h2")?.textContent, "Install 2 packages?");
  assert.match(dialog().textContent!, /They need newer versions of what you have\./);
  assert.equal(dialog().querySelectorAll(".offer-adds li").length, 2, "each thing once");
  await pressKey("Cancel");
  assert.equal(await done, false);
  assert.deepEqual(did, []);
  assert.deepEqual(
    rows("lift.pss")!.map((r) => r.work),
    [undefined, undefined],
  );
  await act(async () => {
    done = n().install("lift.pss", [rows("lift.pss")![0]]);
  });
  await settle();
  assert.equal(dialog().querySelector("h2")?.textContent, "Install control 0.3.1?");
  await pressKey("Install and update");
  await settle();
  assert.equal(await done, true);
  assert.deepEqual(did, ["control after simplicial"]);
  assert.equal(document.querySelector(".dialog"), null);
  await act(async () => root.unmount());
});

test("an app that wants a newer Paperboat: its update is named first, with its key, and nothing is installed", async () => {
  const did: string[] = [];
  const { root, n, rows } = await mount({
    check: async () => [row({ install: control })],
    plan: async () => ({ app_updates: [{ ...simplicial, paperboat: "0.22.0" }] }),
    paperboat: { key: "Open the Launcher", run: () => did.push("launcher") },
    install: async () => void did.push("install"),
  });
  await act(async () => n().ask("lift.pss", undefined));
  await settle();
  let done!: Promise<boolean>;
  await act(async () => {
    done = n().install("lift.pss", rows("lift.pss")!);
  });
  await settle();
  const dialog = document.querySelector(".dialog")!;
  assert.equal(dialog.querySelector("h2")?.textContent, "Update Paperboat first");
  assert.match(dialog.textContent!, /control 0\.3\.1 needs Simplicial 0\.19\.0, which needs Paperboat 0\.22\.0\./);
  await pressKey("Open the Launcher");
  assert.equal(await done, false);
  assert.deepEqual(did, ["launcher"]);
  await act(async () => root.unmount());
});

test("an install that would update this app, which runs: one sentence, and the key opens the Launcher", async () => {
  const did: string[] = [];
  const { root, n, rows } = await mount({
    check: async () => [row({ install: control })],
    plan: async () => ({ updates: [optimization], app_updates: [simplicial] }),
    app: { id: "simplicial", label: "Simplicial", open: () => did.push("launcher") },
    install: async () => void did.push("install"),
  });
  await act(async () => n().ask("lift.pss", undefined));
  await settle();
  let done!: Promise<boolean>;
  await act(async () => {
    done = n().install("lift.pss", rows("lift.pss")!);
  });
  await settle();
  const dialog = document.querySelector(".dialog")!;
  assert.equal(dialog.querySelector("h2")?.textContent, "Update Simplicial first");
  assert.match(
    dialog.textContent!,
    /control 0\.3\.1 needs a newer Simplicial\. Close Simplicial, then update it in the Launcher\./,
  );
  await pressKey("Open Launcher");
  assert.equal(await done, false);
  assert.deepEqual(did, ["launcher"]);
  await act(async () => root.unmount());
});

test("where Paperboat can close this app and open it again, one key updates and installs", async () => {
  const did: unknown[] = [];
  const { root, n, rows } = await mount({
    check: async () => [row({ install: control })],
    plan: async () => ({
      updates: [optimization],
      app_updates: [simplicial],
      ends: [{ kind: "people", words: "2 people are in Lab; what runs there ends" }],
    }),
    app: { id: "simplicial", label: "Simplicial", open: () => did.push("launcher") },
    install: async (_row: unknown, work: { apps: string[] }) => {
      did.push(work.apps);
      return false;
    },
  });
  await act(async () => n().ask("lift.pss", undefined));
  await settle();
  let done!: Promise<boolean>;
  await act(async () => {
    done = n().install("lift.pss", rows("lift.pss")!);
  });
  await settle();
  const dialog = document.querySelector(".dialog")!;
  assert.match(
    dialog.textContent!,
    /control 0\.3\.1 needs a newer Simplicial\. Simplicial saves your work, closes, updates and opens again where you were\./,
  );
  assert.match(dialog.textContent!, /2 people are in Lab; what runs there ends\./);
  await pressKey("Update and open");
  await act(async () => void (await done));
  assert.deepEqual(did, [["simplicial"]]);
  await act(async () => root.unmount());
});
