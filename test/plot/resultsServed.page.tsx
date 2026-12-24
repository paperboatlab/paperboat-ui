// The page resultsServedBrowser.test.ts drives: ResultsPlot over a results file the pbr service holds, the service a
// fake one in the page, an earlier one with #older; with #bare, over a live run and no file, the fake standing where the
// app's relay does. window.served says what it was asked, what was saved and what Import opened.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { pbrClient, type PbrEventSource } from "../../src/pbr/client.ts";
import { writeFrame } from "../../src/pbr/frames.ts";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { LiveResults } from "../../src/results/resultsLive.ts";
import { openResults } from "../../src/results/resultsRemote.ts";

type Asked = { method: string; route: string; query: Record<string, string>; body?: string };
const served = {
  asked: [] as Asked[],
  saved: [] as { path: string; text: string }[],
  imported: [] as { path: string | null; where: string }[],
  errors: [] as string[],
};
(window as unknown as { served: typeof served }).served = served;
window.addEventListener("error", (e) => served.errors.push(String(e.message)));
(window as { paperboatShell?: unknown }).paperboatShell = {
  pickSave: async (name?: string) => `/home/demo/${name}`,
  pickFile: async () => null,
  pickFolder: async () => null,
  reveal: () => {},
};

const N = 101;
const T = Float64Array.from({ length: N }, (_, i) => i / 100);
/** An earlier Paperboat's service: its hello lists nothing, and it has no export or import. */
const older = location.hash === "#older";

const fake = (async (input: string, init?: RequestInit) => {
  const url = new URL(input, "http://pbr.test");
  const route = url.pathname.replace(/^.*\/pbr\/(0\/)?/, "");
  const query = Object.fromEntries(url.searchParams);
  const body = init?.body instanceof Blob ? await init.body.text() : undefined;
  served.asked.push({ method: init?.method ?? "GET", route, query, body });
  const missing = () => Response.json({ error: { code: "missing", message: "no such file" } }, { status: 404 });
  if (route === "hello") return Response.json(older ? {} : { features: ["difference", "export", "import"] });
  if (older && (route === "export" || route === "import"))
    return Response.json({ error: { code: "refused", message: "not served yet" } }, { status: 501 });
  if (route === "import") return Response.json({ path: `${query.dir ?? "runs"}/${query.name} 2026-01-02 03-04.pbr` });
  if (route === "manifest")
    return Response.json({
      kind: "results",
      kind_version: "1.0",
      title: "Step",
      results: {
        table: [{ id: "main" }],
        signal: [{ id: "x", table: "main", name: "Speed", unit: "rad/s" }],
      },
    });
  if (route === "state") return Response.json({ state: "complete", stale: "none" });
  if (route === "results/signals") return Response.json({ tables: [{ id: "main", rows: N, first: 0, last: 1 }] });
  if (route === "results/rows")
    return new Response(
      writeFrame([
        { id: "t", type: "f64", values: T },
        { id: "x", type: "f64", values: Float64Array.from(T, (t) => Math.sin(6 * t)) },
      ]) as BodyInit,
    );
  if (route === "results/records") return Response.json({ part: query.part, rows: [], next: null });
  if (route === "export")
    return new Response(`the service's ${query.as}`, {
      headers: { "Content-Disposition": `attachment; filename="step.${query.as}"` },
    });
  return missing();
}) as typeof fetch;

const client = pbrClient({
  base: "http://pbr.test/pbr/0",
  eventSource: () => ({ addEventListener() {}, close() {}, onerror: null }) as unknown as PbrEventSource,
  fetch: fake,
});

const bare = location.hash === "#bare";
if (bare) window.fetch = fake;
const live = new LiveResults({
  results: { table: [{ id: "main", kind: "variable" }], signal: [{ id: "x", table: "main", name: "Speed" }] },
});
live.append("main", [
  [0, 0],
  [1, 1],
]);

void (bare ? Promise.resolve(live) : openResults("runs/step.pbr", { client })).then((results) =>
  createRoot(document.getElementById("root")!).render(
    <div id="plot" style={{ width: 900, height: 500, display: "flex" }}>
      <ResultsPlot
        results={[results]}
        save={async (path, data) => {
          served.saved.push({ path, text: await data.text() });
        }}
        onImport={(r, path) => served.imported.push({ path, where: r.where })}
      />
    </div>,
  ),
);
