// The kit as the pbr service's client (paperboat-ui#367), on a page a server serves with `pbrRelay` (app-server.js)
// over a running paperboatd: the results files of the folder the server has open, the one picked drawn by `ResultsPlot`
// (Export, Import, the Edited chip and its Undo), and Save results over the kept runs of the app `demo`.
// ?file=runs/step.pbr opens that file first, ?theme=dark is dark. Without the relay the page says what failed.
// test/pbr/demoBrowser.test.ts serves it over a real paperboatd.
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/theme/parts.css";
import { Key } from "../src/controls/Key.tsx";
import { pbrClient } from "../src/pbr/client.ts";
import { ResultsPlot } from "../src/plot/ResultsPlot.tsx";
import { SaveResults } from "../src/plot/SaveResults.tsx";
import { openResults, type RemoteResults } from "../src/results/resultsRemote.ts";
import { useTheme } from "../src/theme/theme.tsx";

const q = new URLSearchParams(location.search);
const client = pbrClient();

const CSS = `
.demo { font: var(--size-sm) var(--font-sans); color: var(--text); background: var(--surface-ground); min-height: 100vh; padding: 16px; box-sizing: border-box; display: grid; gap: 12px; align-content: start; }
.demo .files { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.demo .card { height: 380px; border: 1px solid var(--line); border-radius: var(--radius-lg); overflow: hidden; background: var(--surface-panel); }
`;

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [files, setFiles] = useState<string[]>([]);
  const [shown, setShown] = useState<RemoteResults | null>(null);
  const [said, setSaid] = useState("");
  const [saving, setSaving] = useState(false);

  const list = useCallback(
    () =>
      client
        .find({ kind: "results", deep: true })
        .then((found) => setFiles(found.map((f) => f.path).sort()))
        .catch((e: Error) => setSaid(e.message)),
    [],
  );
  const show = useCallback(
    (path: string) =>
      openResults(path, { client })
        .then(setShown)
        .catch((e: Error) => setSaid(`${path}: ${e.message}`)),
    [],
  );
  useEffect(() => {
    void list();
    const file = q.get("file");
    if (file) void show(file);
  }, [list, show]);

  return (
    <div className="demo">
      <style>{CSS}</style>
      <div className="files">
        {files.map((path) => (
          <Key key={path} kind={path === shown?.path ? "primary" : undefined} size="sm" onClick={() => void show(path)}>
            {path}
          </Key>
        ))}
        <Key size="sm" className="save-key" onClick={() => setSaving(true)}>
          Save results…
        </Key>
        <span role="status">{said}</span>
      </div>
      {shown && (
        <div className="card">
          <ResultsPlot
            key={shown.path}
            results={[shown]}
            app="demo"
            onNotice={setSaid}
            onImport={(r) => {
              setShown(r);
              void list();
            }}
          />
        </div>
      )}
      {saving && (
        <SaveResults
          client={client}
          app="demo"
          name="demo"
          onSaved={(path) => {
            setSaid(`Saved ${path}`);
            void list();
            void show(path);
          }}
          onClose={() => setSaving(false)}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
