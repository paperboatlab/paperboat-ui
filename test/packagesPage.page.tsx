// Test page for packagesPageBrowser.test.ts: the Packages page's list and head in the Launcher's narrow widths, with a
// hub whose name is far longer than the row or the head has room for, and one with a short name.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { useTheme } from "../src/theme/theme.tsx";
import { PackageHead, PackageList, type PackageItem } from "../src/packages/index.ts";

const q = new URLSearchParams(location.search);
const theme = q.get("theme") === "dark" ? "dark" : "light";

// 57 characters
const LONG = "Thermal systems laboratory pump characterisation campaign";
const pkg = (name: string, more: Partial<PackageItem> = {}): PackageItem => ({
  name,
  version: "0.3.0",
  license: "MIT",
  addons: [{ kind: "julia-package", name, version: "0.3.0" }],
  ...more,
});
const LONG_HUB = pkg("mytools", { fromHub: { id: "h2", name: LONG } });
const PACKAGES = [
  pkg("optimization"),
  LONG_HUB,
  pkg("shorttools", { fromHub: { id: "h1", name: "Pump study" } }),
  pkg("julixplot", { pinnedBy: { app: "malachite", label: "Malachite" } }),
];

function Page() {
  useTheme(theme);
  return (
    <div style={{ padding: 16, display: "grid", gap: 24, justifyItems: "start", background: "var(--surface-ground)" }}>
      {/* the Launcher's list: a scrolling column of this width */}
      <div id="list" style={{ width: 362, overflow: "auto", border: "1px solid var(--line)" }}>
        <PackageList packages={PACKAGES} selected="mytools" onSelect={() => {}} />
      </div>
      <div id="head" style={{ width: 420, border: "1px solid var(--line)" }}>
        <PackageHead pkg={LONG_HUB} />
      </div>
      <div id="head-short" style={{ width: 420, border: "1px solid var(--line)" }}>
        <PackageHead pkg={PACKAGES[2]} />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
