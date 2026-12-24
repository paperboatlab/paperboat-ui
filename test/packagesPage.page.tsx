// Test page for packagesPageBrowser.test.ts: the Packages page's list and head at the Launcher's narrow widths, with a
// hub whose name is far longer than the row or the head has room for, one with a short name, a package that comes with
// an app, and rows whose end the app supplies.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { useTheme } from "../src/theme/theme.tsx";
import { PackageHead, PackageList, type PackageItem } from "../src/packages/index.ts";

const q = new URLSearchParams(location.search);
const theme = q.get("theme") === "dark" ? "dark" : "light";

// 57 characters, and a package name of 45
const LONG = "Thermal systems laboratory pump characterisation campaign";
const LONG_NAME = "thermal-systems-pump-characterisation-presets";
const pkg = (name: string, more: Partial<PackageItem> = {}): PackageItem => ({
  name,
  version: "0.3.0",
  license: "MIT",
  addons: [{ kind: "julia-package", name, version: "0.3.0" }],
  ...more,
});
const MALACHITE = { app: "malachite", label: "Malachite" };
const LONG_LABEL = { app: "malachite", label: "Thermal Systems Laboratory Workbench" };
// "0.3.0 · 3 app packages · 4 examples"
const LONG_LINE: Partial<PackageItem> = {
  addons: ["a", "b", "c"].map((name) => ({ kind: "julia-package", name, version: "0.3.0" })),
  examples: 4,
};
const LONG_HUB = pkg("mytools", { fromHub: { id: "h2", name: LONG } });
const PACKAGES = [
  pkg("optimization"),
  LONG_HUB,
  pkg("shorttools", { fromHub: { id: "h1", name: "Pump study" } }),
  pkg("julixplot", { pinnedBy: MALACHITE }),
];

// a list: a scrolling column of this width, as the Launcher's
const List = ({ id, width, packages, end }: { id: string; width: number; packages: PackageItem[]; end?: boolean }) => (
  <div id={id} style={{ width, overflow: "auto", border: "1px solid var(--line)" }}>
    <PackageList
      packages={packages}
      selected="mytools"
      onSelect={() => {}}
      end={end ? () => <Key size="sm">Install</Key> : undefined}
    />
  </div>
);
const Head = ({ id, width, pkg }: { id: string; width: number; pkg: PackageItem }) => (
  <div id={id} style={{ width, border: "1px solid var(--line)" }}>
    <PackageHead pkg={pkg} />
  </div>
);

function Page() {
  useTheme(theme);
  return (
    <div style={{ padding: 16, display: "grid", gap: 24, justifyItems: "start", background: "var(--surface-ground)" }}>
      <List id="list" width={362} packages={PACKAGES} />
      {/* a short name and a short hub name that both fit: neither is cut */}
      <List id="list-300" width={300} packages={[pkg("tools-d", { fromHub: { id: "h1", name: "Pump study" } })]} />
      {/* both names long; a hub package that Malachite also pins; a hub package with an update */}
      <List
        id="list-both"
        width={300}
        packages={[
          pkg(LONG_NAME, { fromHub: { id: "h2", name: LONG } }),
          pkg("pinned-hub", { fromHub: { id: "h2", name: LONG }, pinnedBy: MALACHITE }),
          pkg("updating", { fromHub: { id: "h2", name: LONG }, update: "0.4.0" }),
        ]}
      />
      {/* under the name a line longer than the row: it gives way before the end does */}
      <List
        id="list-sub"
        width={320}
        packages={[
          pkg("notes-kit", { pinnedBy: MALACHITE, ...LONG_LINE }),
          pkg("pump-tools", { fromHub: { id: "h1", name: "Pump study 2026" }, ...LONG_LINE }),
          // a name shorter than its version, beside a hub's name longer than the row
          pkg("fem", { fromHub: { id: "h2", name: LONG }, ...LONG_LINE }),
        ]}
      />
      {/* rows whose end the app supplies (the Launcher's Available tab): the kit does not change them */}
      <List id="list-240-key" width={240} packages={[pkg("optimization"), pkg(LONG_NAME)]} end />
      <Head id="head" width={420} pkg={LONG_HUB} />
      <Head id="head-short" width={420} pkg={PACKAGES[2]} />
      {[420, 360, 300, 260].flatMap((width) => [
        <Head key={`m${width}`} id={`comes-${width}`} width={width} pkg={pkg("notes-kit", { pinnedBy: MALACHITE })} />,
        <Head
          key={`l${width}`}
          id={`comes-long-${width}`}
          width={width}
          pkg={pkg("notes-kit", { pinnedBy: LONG_LABEL })}
        />,
      ])}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
