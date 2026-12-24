// The page resultsEditedBrowser.test.ts drives: ResultsPlot over a results file whose data was edited, held by a fake
// pbr service in the page. #dark, #compare (beside a file never edited) and #noapp (an app that doesn't say who it
// is). window.served says what the service was asked.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/theme/parts.css";
import { pbrClient, type PbrEventSource } from "../../src/pbr/client.ts";
import { writeFrame } from "../../src/pbr/frames.ts";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { openResults, type RemoteResults } from "../../src/results/resultsRemote.ts";

type Asked = { method: string; route: string; query: Record<string, string>; body?: string; match?: string };
const served = { asked: [] as Asked[], errors: [] as string[], notices: [] as string[] };
(window as unknown as { served: typeof served }).served = served;
window.addEventListener("error", (e) => served.errors.push(String(e.message)));

const hash = location.hash.slice(1).split(",");
if (hash.includes("dark")) document.documentElement.dataset.theme = "dark";

const N = 201;
const T = Float64Array.from({ length: N }, (_, i) => i / 40);
/** The motor's speed; `edited`, with its sensor's spike taken out. */
const speed = (edited: boolean) =>
  Float64Array.from(T, (t) => 52 * (1 - Math.exp(-2.2 * t)) + (!edited && t > 2.05 && t < 2.3 ? 14 : 0));
let undone = false;
const at = "2026-12-14T";
const marks = () => [
  ...(undone
    ? [
        {
          n: 3,
          at: `${at}17:00:00Z`,
          app: "articula",
          via: "paperboatd",
          by: "ada@lab",
          what: "undo",
          undoes: 2,
          summary: "Undid: Set 11 values of motor.w",
          in_force: true,
          undoable: true,
        },
      ]
    : []),
  {
    n: 2,
    at: `${at}16:20:00Z`,
    app: "articula",
    via: "paperboatd",
    by: "ada@lab",
    what: "data",
    summary: "Set 11 values of motor.w",
    note: "Sensor spike removed",
    spans: [{ table: "main", from: 2.05, to: 2.3 }],
    in_force: !undone,
    undoable: !undone,
  },
  {
    n: 1,
    at: `${at}15:58:00Z`,
    app: "simplicial",
    via: "paperboatd",
    by: "bo@lab",
    what: "meta",
    summary: "Renamed the results",
    in_force: true,
    undoable: false,
  },
];

const client = pbrClient({
  base: "http://pbr.test/pbr/0",
  eventSource: () => ({ addEventListener() {}, close() {}, onerror: null }) as unknown as PbrEventSource,
  fetch: (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const route = url.pathname.replace("/pbr/0/", "");
    const query = Object.fromEntries(url.searchParams);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    served.asked.push({
      method: init?.method ?? "GET",
      route,
      query,
      body: init?.body as string,
      match: headers["If-Match"],
    });
    const file = query.path ?? "";
    const edited = file === "runs/motor-step.pbr";
    const etag = edited && undone ? '"v2"' : '"v1"';
    if (route === "hello") return Response.json({ features: ["difference", "export", "import"] });
    if (route === "manifest")
      return Response.json(
        {
          kind: "results",
          kind_version: "1.0",
          title: edited ? "motor step" : "motor step, first",
          results: {
            guaranteed: true,
            table: [{ id: "main" }],
            signal: [{ id: "motor.w", table: "main", name: "Speed", unit: "rad/s" }],
          },
        },
        { headers: { ETag: etag } },
      );
    if (route === "state") return Response.json({ state: "complete", stale: "none", edited: edited && !undone });
    if (route === "results/signals") return Response.json({ tables: [{ id: "main", rows: N, first: 0, last: 5 }] });
    if (route === "results/rows")
      return new Response(
        writeFrame([
          { id: "t", type: "f64", values: T },
          { id: "motor.w", type: "f64", values: speed(edited && !undone) },
        ]) as BodyInit,
      );
    if (route === "results/records") return Response.json({ part: query.part, rows: [], next: null });
    if (route === "edits") return Response.json({ edits: marks() });
    if (route === "undo") {
      undone = true;
      return Response.json({ edit: 3, mark: marks()[0] }, { headers: { ETag: '"v2"' } });
    }
    return Response.json({ error: { code: "missing", message: "no such route" } }, { status: 404 });
  }) as typeof fetch,
});

const paths = ["runs/motor-step.pbr", ...(hash.includes("compare") ? ["runs/first.pbr"] : [])];
void Promise.all(paths.map((path) => openResults(path, { client }))).then((files: RemoteResults[]) =>
  createRoot(document.getElementById("root")!).render(
    <div id="plot" style={{ width: 900, height: 500, display: "flex" }}>
      <ResultsPlot
        results={files}
        {...(hash.includes("noapp") ? {} : { app: "articula", appVersion: "1.0" })}
        onNotice={(text) => served.notices.push(text)}
      />
    </div>,
  ),
);
