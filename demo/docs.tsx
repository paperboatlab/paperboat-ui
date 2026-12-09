// The F1 docs panel (paperboat-ui#301; the approved mockup malachite-reader-4ed7, section 7 B) in an app's window, on a
// fixture docs export (test/fixtures/docsExport.ts: the reader's guide): `npm run demo`, then open demo/docs.html.
// Click a block and press F1: the lag opens the panel at "Wiring a station", its heading The first-order lag; the
// canvas at "Placing blocks"; the Scope, whose id no note documents, its page on paperboatlab.org. The Docs key, or F1
// with nothing that has an id, shows and hides the panel. ?theme=dark. docsBrowser.test.ts opens this page too:
// window.docs says what the page saw.
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { appDocs } from "../src/help/appDocs.ts";
import { DocsKey, DocsPanel } from "../src/reader/index.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { EXPORT_FILES } from "../test/fixtures/docsExport.ts";

const q = new URLSearchParams(location.search);
const theme = q.get("theme") === "dark" ? "dark" : "light";
const w = window as unknown as { docs: { opened: string[] } };
w.docs = { opened: [] };
// the browser and Open in reader, noted (and opened, outside a test)
const open = window.open.bind(window);
window.open = ((url?: string | URL, name?: string, features?: string) => {
  w.docs.opened.push(String(url));
  return q.has("test") ? null : open(url, name, features);
}) as typeof window.open;

const { f1Key, panel } = appDocs({
  app: "simplicial",
  ids: [{ id: "simplicial.panel.canvas", kind: "panel", title: "Canvas" }],
  messages: [],
  // the export's files from the fixture (a page on file:// can't fetch), its pages the frame demo/docs-frame.html stands
  // in for; Open in reader, the kit's reader demo at the page
  reader: {
    base: "./",
    load: async (file) => {
      if (!(file in EXPORT_FILES)) throw new Error(`no ${file}`);
      return EXPORT_FILES[file];
    },
    url: ({ page, heading }, bare) =>
      `${bare ? "docs-frame.html?embed&bare&" : "reader.html?"}page=${encodeURIComponent(page)}${theme === "dark" ? "&theme=dark" : ""}${heading ? `#${heading}` : ""}`,
  },
});

const BLOCKS = [
  { name: "Step", sub: "step1", help: undefined },
  { name: "First-order lag", sub: "lag1 · K 2 · τ 0.5", help: "simplicial.block.lag" },
  { name: "Scope", sub: "scope1", help: "simplicial.block.scope" },
];

function App() {
  useTheme(theme);
  useEffect(() => {
    const key = f1Key();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="win frame" style={{ height: "100vh", display: "grid", gridTemplateRows: "var(--bar-height) 1fr" }}>
      <style>{`
        *, *::before, *::after { box-sizing: border-box; }
        .demo-row { display: flex; padding: 0 0 var(--gutter) var(--gutter); min-height: 0; }
        .demo-canvas { flex: 1; display: flex; align-items: center; justify-content: center; gap: 48px; }
        .demo-block { all: unset; display: grid; gap: 4px; text-align: center; padding: 10px 18px; border: 1px solid var(--line-ink);
          border-radius: var(--radius-md); background: var(--surface-raised); font: var(--size-xs) var(--font-sans); color: var(--text); cursor: default; }
        .demo-block small { font: var(--size-3xs) var(--font-mono); color: var(--text-muted); }
        .demo-block:focus { outline: 2px solid var(--focus); outline-offset: 2px; }
      `}</style>
      <header className="bar">
        <span className="lk">
          <span className="wm">Simplicial</span>
        </span>
        <span className="bend">
          <DocsKey panel={panel!} />
        </span>
      </header>
      <div className="demo-row">
        <div className="bay demo-canvas" data-help="simplicial.panel.canvas" data-focus>
          {BLOCKS.map((b) => (
            <button key={b.name} type="button" className="demo-block" data-help={b.help}>
              {b.name}
              <small>{b.sub}</small>
            </button>
          ))}
        </div>
        <DocsPanel panel={panel!} />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
