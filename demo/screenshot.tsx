// Screenshot and annotate (src/annotate/Screenshot.tsx): `npm run demo`, then open demo/screenshot.html over http
// (npx http-server, or any static server: the page reads its own stylesheets to paint the marks) and press the bar's
// Screenshot and annotate… (an app has it in its View menu and Ctrl K).
// ?app=simplicial (any app: its accent), &theme=dark. A small window as an app has it (a bar with Run cell, Files, the
// Script, the Console), with Screenshot wired in as an app wires it: its commands in the registry, its element in
// the tree, Save writing into `window.saved` (each file's path, type and bytes as a data URL) and saying so in a toast.
// `window.foldFiles()` takes Files out of the window, for Retake. screenshotBrowser.test.ts drives this page.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { APPS, useScreenshot, type App as AppId, type ShotFile } from "../src/annotate/index.ts";
import { Toasts, useShortcuts, useToasts } from "../src/index.ts";

const q = new URLSearchParams(location.search);
const app = (APPS as readonly string[]).includes(q.get("app") ?? "") ? (q.get("app") as AppId) : "julix";

const w = window as unknown as {
  saved?: { path: string; type: string; data: string }[];
  foldFiles?: () => void;
  notes: string[];
};
w.notes = [];
document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";
document.documentElement.dataset.app = app;

const read = (b: Blob) =>
  new Promise<string>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.readAsDataURL(b);
  });

function App() {
  const [files, setFiles] = useState(true);
  const toasts = useToasts();
  w.foldFiles = () => setFiles(false);
  const shot = useScreenshot({
    app,
    folder: "tank-level",
    save: async (out: ShotFile[]) => {
      w.saved = await Promise.all(
        out.map(async (f) => ({ path: f.path, type: f.data.type, data: await read(f.data) })),
      );
    },
    setup: () => ({ open: { wait: { help: "files" } } }),
    notify: (t) => {
      w.notes.push(t.title);
      toasts.show(t);
    },
  });
  useShortcuts(shot.commands);
  return (
    <div
      style={{
        display: "grid",
        gridTemplateRows: "48px 1fr 200px",
        height: "100vh",
        background: "var(--surface-ground)",
      }}
    >
      <header style={{ display: "flex", alignItems: "center", gap: 12, padding: "0 16px" }}>
        <b style={{ textTransform: "capitalize" }}>{app}</b>
        <button type="button" className="key" onClick={() => shot.commands[0].run()}>
          Screenshot and annotate…
        </button>
        <button type="button" className="key" data-help="run-cell" aria-label="Run the cell at the cursor">
          Run cell
        </button>
      </header>
      <main style={{ display: "grid", gridTemplateColumns: files ? "260px 1fr" : "1fr", gap: 12, padding: "0 12px" }}>
        {files && (
          <section className="panel" aria-label="Files" data-help="files" style={{ padding: 12 }}>
            <button type="button" className="key">
              tank-level.jl
            </button>
          </section>
        )}
        <section className="panel" aria-label="Script" style={{ padding: 12 }}>
          A, k = 0.015, 2.1e-4
        </section>
      </main>
      <section className="panel" aria-label="Console" data-help="console" style={{ margin: 12, padding: 12 }}>
        julia&gt;
      </section>
      {shot.element}
      <Toasts toasts={toasts.toasts} onDismiss={toasts.dismiss} />
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
