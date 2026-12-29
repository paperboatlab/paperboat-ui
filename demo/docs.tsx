// The docs window (paperboat-ui#380) in an app's window: over a canvas, or over code with ?app=julix. `npm run demo`,
// then serve demo/ with any web server and open docs.html. Click a part and press F1: the window opens at its page; F1 with nothing
// that has a help id, shows and hides it. As it is, the export is a fixture (test/fixtures/docsExport.ts: the reader's
// guide) and its pages are demo/docs-frame.html's. Served by a web server with a real docs export beside it, ?docs=
// names its folder (?docs=/docs/). ?theme=dark. docsWindowBrowser.test.ts opens this page: window.docs says what it saw.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Dialog } from "../src/dialogs/Dialog.tsx";
import { Key } from "../src/controls/Key.tsx";
import { DEFAULT_EDITOR_SETTINGS, Editor, languageFor } from "../src/editor/index.ts";
import { appDocs } from "../src/help/appDocs.ts";
import { Toasts, useToasts } from "../src/feedback/Toasts.tsx";
import { AppMark } from "../src/icons/AppMark.tsx";
import { DocsWindow } from "../src/reader/index.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { EXPORT_FILES } from "../test/fixtures/docsExport.ts";

const q = new URLSearchParams(location.search);
const theme = q.get("theme") === "dark" ? "dark" : "light";
const code = q.get("app") === "julix";
const app = code ? "julix" : "simplicial";
const real = q.get("docs");
document.documentElement.dataset.app = app;

// `said`: a failed message's toast, as an app says one, with Learn more for `id` (a server's, under the app's `msg`)
const w = window as unknown as { docs: { opened: string[]; said?: (id: string, msg?: string) => void } };
w.docs = { opened: [] };
// a website opened, noted: the docs never open one
window.open = ((url?: string | URL) => {
  w.docs.opened.push(String(url));
  return null;
}) as typeof window.open;

const { f1Key, docsWindow, docsUrl } = appDocs({
  app,
  ids: [{ id: "simplicial.panel.canvas", kind: "panel", title: "Canvas" }],
  messages: [],
  // the fixture's files (a page on file:// can't fetch), its pages the frame demo/docs-frame.html stands in for
  reader: real ?? {
    base: "./",
    load: async (file) => {
      if (!(file in EXPORT_FILES)) throw new Error(`no ${file}`);
      return EXPORT_FILES[file];
    },
    url: ({ page, heading }) =>
      `docs-frame.html?embed&page=${encodeURIComponent(page)}${heading ? `#${encodeURIComponent(heading)}` : ""}`,
  },
});

/** A block of the canvas: where it stands, and its help id. */
const BLOCKS = [
  { name: "Step", sub: "step1", x: 40, y: 90, help: undefined },
  { name: "PID", sub: "Kp 12 · Kd 2.4", x: 220, y: 90, help: "simplicial.block.pid" },
  { name: "First-order lag", sub: "lag1 · K 2 · τ 0.5", x: 210, y: 240, help: "simplicial.block.lag" },
  { name: "Scope", sub: "scope1", x: 40, y: 240, help: "simplicial.block.scope" },
];

const SCRIPT = `## The cart-pole, linearised upright
using LinearAlgebra

M, m, l, g = 1.0, 0.2, 0.5, 9.81
A = [0 1 0 0
     0 0 -m*g/M 0
     0 0 0 1
     0 0 (M + m)*g/(M*l) 0]
B = [0, 1/M, 0, -1/(M*l)]

## Is it controllable?
C = hcat(B, A*B, A^2*B, A^3*B)
rank(C) == 4

## The poles without feedback
eigvals(A)
`;

function Canvas() {
  return (
    <div
      className="bay demo-canvas"
      // Simplicial's own id for it, in its real export
      data-help={real ? "simplicial.panel.flow" : "simplicial.panel.canvas"}
      data-focus
      tabIndex={-1}
    >
      <svg aria-hidden="true">
        <path d="M96 116H220M281 140V240M210 266H108M40 266H20V116h20" />
      </svg>
      {BLOCKS.map((b) => (
        <button
          key={b.name}
          type="button"
          className="demo-block"
          // (a real export has no pages for single blocks, as Simplicial gives them no ids: F1 there is the panel's)
          data-help={real ? undefined : b.help}
          style={{ left: b.x, top: b.y }}
        >
          {b.name}
          <small>{b.sub}</small>
        </button>
      ))}
    </div>
  );
}

function Code() {
  return (
    <div className="bay demo-code" data-help="julix.panel.script">
      <Editor
        ariaLabel="balance.jl"
        language={languageFor("balance.jl")}
        settings={{ ...DEFAULT_EDITOR_SETTINGS, lint: false }}
        appTheme={theme}
        value={SCRIPT}
      />
    </div>
  );
}

function App() {
  useTheme(theme);
  const [settings, setSettings] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const { toasts, show, dismiss } = useToasts();
  w.docs.said = (id, msg = id) => show({ title: "Couldn't save the flow", state: "failed", help: docsUrl(id), msg });
  useEffect(() => {
    const key = f1Key();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="win frame demo-app">
      <style>{`
        *, *::before, *::after { box-sizing: border-box; }
        .demo-app { height: 100vh; display: grid; grid-template-rows: var(--bar-height) 1fr; }
        .demo-row { display: flex; padding: 0 var(--gutter) var(--gutter); min-height: 0; }
        .demo-canvas, .demo-code { flex: 1; min-width: 0; position: relative; overflow: hidden; }
        .demo-canvas { background: radial-gradient(var(--line) 1px, transparent 1px) 0 0 / 18px 18px var(--surface-panel); }
        .demo-canvas svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: var(--line-strong); stroke-width: 1.5; }
        .demo-code { background: var(--surface-panel); }
        .demo-code .pb-editor { height: 100%; }
        .demo-block { all: unset; position: absolute; display: grid; gap: 4px; text-align: center; padding: 8px 14px; border: 1px solid var(--line-ink);
          border-radius: var(--radius-md); background: var(--surface-raised); font: var(--size-xs) var(--font-sans); color: var(--text); cursor: default; }
        .demo-block small { font: var(--size-3xs) var(--font-mono); color: var(--text-muted); }
        .demo-block:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
      `}</style>
      <header className="bar">
        <span className="lk">
          <AppMark app={app} size={26} />
          <span className="wm">{code ? "Julix" : "Simplicial"}</span>
        </span>
        <span className="bend">
          {/* F1 in a dialog brings the docs over it */}
          <button type="button" className="key demo-settings" onClick={() => setSettings(true)}>
            Run settings…
          </button>
        </span>
      </header>
      <div className="demo-row">{code ? <Code /> : <Canvas />}</div>
      {settings && (
        <Dialog
          type="sheet"
          title="Run settings"
          help={`${app}.dialog.run-settings`}
          focus="input"
          onClose={() => setSettings(false)}
          actions={<Key onClick={() => setSettings(false)}>Done</Key>}
        >
          <label className="well">
            <input defaultValue="10" aria-label="Duration" />
            <em>seconds</em>
          </label>
        </Dialog>
      )}
      {shortcuts && (
        <Dialog type="sheet" title="Keyboard shortcuts" onClose={() => setShortcuts(false)}>
          <p>
            <kbd>F1</kbd> the docs
          </p>
        </Dialog>
      )}
      <DocsWindow docs={docsWindow} shortcuts={() => setShortcuts(true)} />
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
