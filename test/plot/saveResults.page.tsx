// The page saveResultsBrowser.test.ts drives: the Save results dialog over a fake pbr service in the page, which keeps
// two ended runs and one still going. window.saved says what the service was asked and what the dialog answered.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/theme/parts.css";
import { pbrClient } from "../../src/pbr/client.ts";
import { SaveResults } from "../../src/plot/SaveResults.tsx";

type Asked = { method: string; route: string; query: Record<string, string>; body?: Record<string, unknown> };
const saved = { asked: [] as Asked[], paths: [] as string[], errors: [] as string[] };
(window as unknown as { saved: typeof saved }).saved = saved;
window.addEventListener("error", (e) => saved.errors.push(String(e.message)));

const kept = (path: string, state: string, at: string) => ({ path, title: "Motor step", state, created: at });
const RUNS = [
  kept("run3.pbr", "writing", "2026-01-02T10:02:00Z"),
  kept("run2.pbr", "complete", "2026-01-02T10:01:00Z"),
  kept("run1.pbr", "complete", "2026-01-02T10:00:00Z"),
];

const client = pbrClient({
  base: "http://pbr.test/pbr/0",
  fetch: (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const route = url.pathname.replace("/pbr/0/", "");
    const query = Object.fromEntries(url.searchParams);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    saved.asked.push({ method: init?.method ?? "GET", route, query, body });
    const missing = () => Response.json({ error: { code: "missing", message: "no such file" } }, { status: 404 });
    const second = query.path === "run2.pbr";
    if (route === "find") return Response.json({ files: query.root === "spool:articula" ? RUNS : [] });
    if (route === "head") return query.path === "runs/taken.pbr" ? Response.json({ path: query.path }) : missing();
    if (route === "subset") return Response.json({ path: body.to.path ?? `runs/${body.to.name} as-named.pbr` });
    if (route === "file") return Response.json({ path: query.path });
    // the kept runs' own: only on their root
    if (query.root !== "spool:articula") return missing();
    if (route === "manifest")
      return Response.json({
        kind: "results",
        kind_version: "1.0",
        ...(second && { description: "J = 0.035" }),
        results: {
          ...(second && { solver: { method: "dassl" } }),
          table: [{ id: "main" }],
          signal: [{ id: "w", table: "main" }, ...(second ? [{ id: "i", table: "main" }] : [])],
          view: second ? [{ name: "Speed" }] : [],
        },
      });
    if (route === "state") return Response.json({ state: "complete", stale: "none" });
    if (route === "results/signals") return Response.json({ tables: [{ id: "main", rows: 2, first: 0, last: 1 }] });
    if (route === "results/records")
      return Response.json({
        part: query.part,
        rows: second ? [{ name: "J" }, { name: "R" }, { name: "L" }] : [],
        next: null,
      });
    if (route === "parts")
      return Response.json({ parts: second ? [{ path: "log.csv" }, { path: "sources/DCMotor.mo" }] : [] });
    return missing();
  }) as typeof fetch,
});

function Page() {
  const [open, setOpen] = useState(true);
  return open ? (
    <SaveResults
      client={client}
      app="articula"
      appVersion="1.2.3"
      name="DCMotor"
      onSaved={(path) => saved.paths.push(path)}
      onClose={() => setOpen(false)}
    />
  ) : (
    <button type="button" id="again" onClick={() => setOpen(true)}>
      Save results…
    </button>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
