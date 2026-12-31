// The page resultsReadoutBrowser.test.ts drives: a run of two signals with long names in a narrow plot (#narrow) and
// in a wide one (#wide).
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { memoryStore } from "../../src/pbr/write.ts";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { readResults, type Results } from "../../src/results/resultsRead.ts";
import { ResultsWriter } from "../../src/results/resultsWrite.ts";

const IDS = ["craft.body.frame_a.r_0[1]", "craft.body.frame_a.r_0[2]"];

async function run(): Promise<Results> {
  const w = new ResultsWriter({
    store: memoryStore(),
    manifest: {
      created: new Date("2026-12-31T09:00:00Z"),
      title: "Craft",
      results: {
        guaranteed: true,
        run: { status: "finished", start: 0, stop: 1 },
        table: [{ id: "main", kind: "fixed", dt: 0.01 }],
        signal: IDS.map((id) => ({ id, table: "main", name: id, unit: "m", path: id })),
        view: [{ name: "Position", mode: "time", signals: IDS }],
      },
    },
  });
  const main = await w.table("main", ["t", ...IDS]);
  for (let k = 0; k <= 100; k++) await main.row([k / 100, Math.sin(k / 10), Math.cos(k / 10)]);
  return readResults(await new Response((await w.finish()).zip()).blob());
}

function Page() {
  const [results, setResults] = useState<Results | null>(null);
  useEffect(() => {
    void run().then((r) => {
      setResults(r);
      (window as unknown as { ready: boolean }).ready = true;
    });
  }, []);
  if (!results) return null;
  return (
    <>
      {(["narrow", "wide"] as const).map((id) => (
        <div key={id} id={id} style={{ width: id === "narrow" ? 340 : 760, height: 300, display: "grid" }}>
          <ResultsPlot results={[results]} />
        </div>
      ))}
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
