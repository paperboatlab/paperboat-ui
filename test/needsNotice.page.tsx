// The page needsNoticeBrowser.test.ts opens in Chromium: NeedsNotice with a short name, VehicleInterfaces 2.0.2 and a
// name of 40 letters, one row each with its own words and key (the long name in the words and the key too). `?w=` is the notice's width, `?theme=dark`.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { useTheme } from "../src/index.ts";
import { type NeedRow, NeedsNotice } from "../src/packages/index.ts";

const q = new URLSearchParams(location.search);
const need = (name: string, version: string, more: Partial<NeedRow> = {}): NeedRow => ({
  kind: "modelica-library",
  name,
  range: version,
  state: "missing",
  have: null,
  from: null,
  install: { package: name, version, update: false },
  sub: "Modelica library",
  ...more,
});
const needs = [
  need("IBPSA", "3.0.0", {
    state: "old",
    have: "2.1.0",
    install: { package: "IBPSA", version: "3.0.0", update: true },
  }),
  need("VehicleInterfaces", "2.0.2"),
  need("BuildingPerformanceSimulationLibraryKit", "1.12.0"),
  need("AixLib", "1.3.2", { state: "unknown", install: null }),
];
const none = () => {};

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  return (
    <div
      style={{
        background: "var(--surface-panel)",
        boxSizing: "border-box",
        padding: 8,
        width: Number(q.get("w") ?? 1000) + 16,
      }}
    >
      <NeedsNotice
        title="PumpStation.mo uses 3 libraries you don't have."
        text="Read from its uses() annotation. The model opens; it checks once they are loaded."
        needs={needs}
        onInstall={none}
        onInstallAll={none}
        onFind={none}
        onHide={none}
      />
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
