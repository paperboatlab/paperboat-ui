// The floating preview of another app's file, in a window like Simplicial's (files in a card over the view) or, with
// ?app=articula, in one with its files in a side panel: `npm run demo`, then open demo/preview.html. A click on a file
// another app owns shows it; the app's own opens here (the canvas says so). ?theme=dark, ?dir=rtl, ?scale=1.25,
// ?setting=app (straight to the app), ?missing=julix (not installed). runs/step.pbr is the motor step as Simplicial
// wrote it, answered by a stand-in for the pbr service; ?hold says who wrote it only once window.said() is called, as a
// large file does, and ?wrote=articula says that app did. test/filePreviewBrowser.test.ts drives it.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "./preview.css";
import { Key } from "../src/controls/Key.tsx";
import { FileTree, type FileEntry } from "../src/files/FileTree.tsx";
import { pbrClient } from "../src/pbr/client.ts";
import { useFilePreview } from "../src/preview/index.ts";
import type { Scale } from "../src/theme/scale.ts";
import { useScale } from "../src/theme/scale.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import { HubFiles } from "../src/workspace/HubFiles.tsx";
import type { AppEntry } from "../src/workspace/morph.ts";
import { motorStep } from "../test/fixtures/motorStep.ts";
import { serving } from "../test/fixtures/servedResults.ts";

const q = new URLSearchParams(location.search);
document.documentElement.dir = q.get("dir") ?? "ltr";
const SELF = q.get("app") === "articula" ? "articula" : "simplicial";

const APPS: AppEntry[] = [
  { name: "simplicial", label: "Simplicial", opens: ["psf", "pst", "pss"], views: ["pbr"] },
  { name: "articula", label: "Articula", opens: ["mo", "fmu"], views: ["pbr"] },
  { name: "julix", label: "Julix", opens: ["jl", "mx"], views: ["pbr"] },
  { name: "malachite", label: "Malachite", opens: ["md", "mnb"], views: ["pbr"] },
].map((a) => ({ ...a, installed: a.name === q.get("missing") ? null : {} }));

const node = (id: string, type: string, x: number, y: number) => ({ id, type, pos: [x, y] });
const wire = (from: string, to: string, port = "u") => ({ from: [from, "y"], to: [to, port] });
const FLOW = JSON.stringify({
  paperboat: 1,
  station: { name: "cart-pole" },
  flow: {
    nodes: [
      node("push", "step", 0, 120),
      node("force", "sum", 140, 60),
      node("pendulum", "pendulum", 280, 40),
      node("state", "mux", 420, 40),
      node("feedback", "multiply", 560, 0),
      node("angle", "scope", 560, 120),
    ],
    edges: [
      wire("push", "force"),
      wire("force", "pendulum"),
      wire("pendulum", "state"),
      wire("state", "feedback"),
      wire("state", "angle"),
    ],
  },
});

const NOTE = `# The balance flow

The flow that holds the pendulum up: the model as a station block, its four outputs into the state, and the gain **K** from Julix. A line this long wraps in a note.

## What to check

- The push starts at 1 s and is 0.5 N.
- The angle settles in less than 3 s.
- The cart ends where it began.
`;
const CODE = `# Balance gains for the cart and pole
using LinearAlgebra, ControlSystems

A = [0 1 0 0; 0 0 -0.98 0; 0 0 0 1; 0 0 21.56 0]; B = [0, 1, 0, -2]; Q = diagm([1.0, 1.0, 10.0, 1.0]); R = 0.1 # a long line stays on one line

K = lqr(Continuous, A, B, Q, R)
`;
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
<rect width="640" height="400" fill="#f4f1ea"/><path d="M40 360H600M40 360V40" stroke="#666" stroke-width="2" fill="none"/>
<path d="M40 360C140 360 150 90 240 90S330 200 400 170S520 140 600 150" stroke="#b4532a" stroke-width="3" fill="none"/></svg>`;

const FILES: Record<string, string | Uint8Array> = {
  "design/lqr.jl": CODE,
  "design/step.svg": PICTURE,
  "flows/balance.psf": FLOW,
  "model/Pendulum.fmu": new Uint8Array([80, 75, 3, 4, 0, 0]),
  "model/Pendulum.mo": "model Pendulum\n  Real theta(start = 0.1);\nequation\n  der(theta) = -theta;\nend Pendulum;\n",
  "notes/balance.md": NOTE,
  "data/run.bin": new Uint8Array([0, 1, 2, 3]),
  "data/sweep.csv": "t,theta\n".concat("0.001,0.1234567\n".repeat(150_000)),
};

const PATHS = [
  "design",
  "design/lqr.jl",
  "design/step.svg",
  "flows",
  "flows/balance.psf",
  "model",
  "model/Pendulum.fmu",
  "model/Pendulum.mo",
  "notes",
  "notes/balance.md",
  "data",
  "data/run.bin",
  "data/sweep.csv",
  "runs",
  "runs/step.pbr",
  "runs/torn.pbr",
];
const ROWS: FileEntry[] = PATHS.map((path) => ({
  path,
  name: path.split("/").pop()!,
  kind: path.includes("/") ? "file" : "folder",
  depth: path.split("/").length - 1,
}));

/** What the page did, for the test. */
const log: string[] = [];
(window as unknown as { log: string[] }).log = log;
/** ?hold: who wrote each results file asked about, until the test says it. */
const held: (() => void)[] = [];
(window as unknown as { said: () => void }).said = () => {
  for (const say of held.splice(0)) say();
};
const originOf = (path: string) => {
  log.push(`origin ${path}`);
  const app = q.get("wrote") ?? "simplicial";
  return q.has("hold") ? new Promise<string>((say) => held.push(() => say(app))) : Promise.resolve(app);
};
const read = async (path: string) => {
  log.push(`read ${path}`);
  const body = FILES[path];
  return body === undefined ? new Response("", { status: 404 }) : new Response(body as BodyInit);
};

/** The pbr service over the motor step; any other file is refused as the service refuses a torn one. */
const step = motorStep().then(serving);
const results = pbrClient({
  fetch: async (input) => {
    const url = new URL(String(input), "http://demo");
    const query = Object.fromEntries(url.searchParams);
    if (query.path !== "runs/step.pbr")
      return Response.json(
        { error: { code: "not-container", message: `not-container: ${query.path}: not a zip` } },
        { status: 422 },
      );
    const answer = (await step)({ route: url.pathname.replace("/__paperboat/pbr/", ""), query });
    if (answer instanceof Response) return answer;
    if (answer instanceof Uint8Array || typeof answer === "string") return new Response(answer as BodyInit);
    return Response.json(answer, { headers: { ETag: '"step"' } });
  },
});

function App() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  useScale(Number(q.get("scale") ?? 1) as Scale);
  const [fly, setFly] = useState(false);
  const [own, setOwn] = useState("cart-pole.psf");
  const [presses, setPresses] = useState(0);
  const preview = useFilePreview({
    apps: APPS,
    self: SELF,
    settings: { open: "window", otherFiles: q.get("setting") === "app" ? "app" : "preview" },
    here: (path) => {
      log.push(`here ${path}`);
      setOwn(path);
    },
    openIn: async (app, path) => {
      log.push(`openIn ${app} ${path}`);
      return { url: `about:blank#${app}` };
    },
    before: async () => {
      log.push("before");
      return true;
    },
    read,
    originOf,
    results,
  });
  return (
    <div className="win frame demo-win">
      <header className="bar">
        <span className="lk">
          <span className="wm">{SELF === "articula" ? "Articula" : "Simplicial"}</span>
        </span>
        {SELF === "simplicial" && (
          <Key
            size="sm"
            kind="quiet"
            round
            className="demo-files"
            icon="folder"
            label="Show files"
            onClick={() => setFly((o) => !o)}
          />
        )}
        <span className="demo-end">
          <Key size="sm" onClick={() => log.push("run")}>
            Run
          </Key>
        </span>
      </header>
      <div className="demo-ws">
        {SELF === "articula" && (
          <aside className="panel side demo-tree" aria-label="Files">
            <FileTree
              entries={ROWS}
              ariaLabel="Files"
              actions={{ onOpen: (e) => e.kind === "file" && preview.open(e.path) }}
            />
          </aside>
        )}
        <main className="bay demo-bay">
          <section className="panel demo-canvas" data-focus="" aria-label="Flow">
            <div className="panel-head">
              <b dir="ltr">{own}</b>
              <Key size="sm" className="demo-block" onClick={() => setPresses((n) => n + 1)}>
                Add block ({presses})
              </Key>
            </div>
            <div className="panel-body">
              <span className="notch-mark">
                <span className="demo-notch">Ready</span>
              </span>
            </div>
          </section>
          <HubFiles
            open={fly}
            onClose={() => setFly(false)}
            name="pendulum-lab"
            load={async () => ROWS}
            onOpen={(path) => preview.open(path)}
            trigger=".demo-files"
          />
        </main>
        <aside className="panel side demo-side" aria-label="Variables">
          <div className="panel-head">
            <b>Variables</b>
          </div>
          <Key size="sm" className="demo-link" onClick={() => preview.open("notes/balance.md")}>
            About the flow
          </Key>
        </aside>
      </div>
      {preview.window}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
