// The Packages page's parts (`@paperboatlab/ui/packages`, paperboat#258): `npm run demo`, then open demo/packages.html.
// The Launcher's Packages page: the tabs, the grouped list (one package with its own icon, one waiting, one that comes
// with Julix, two from a hub, one of them with a long hub name), the chosen package's head, add-ons, examples and facts; Developer's doctor list. &theme=dark,
// &pkg=julixplot, &tab=developer.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { Tag } from "../src/controls/Pill.tsx";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import {
  AddonTable,
  DoctorList,
  ExampleRow,
  LicenceBadge,
  PackageFacts,
  PackageHead,
  PackageList,
  PinnedNote,
  UsedBy,
  packageTabs,
  type PackageItem,
  type PackageTab,
} from "../src/packages/index.ts";
import { ToolkitCard } from "../src/toolkits/index.ts";

const q = new URLSearchParams(location.search);
// a package's own icon: an image (its hash is in its signed index entry)
const ICON = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='#365f8c'/><path d='M10 48h44' stroke='#cfe0f2' stroke-width='3'/><rect x='20' y='36' width='24' height='10' rx='3' fill='#ffd27a'/><path d='M32 36L44 13' stroke='#fff' stroke-width='4' stroke-linecap='round'/></svg>")}`;
const julia = { by: "runtime julia", label: "julia 1.11 runtime" },
  simplicial = { by: "app simplicial", label: "Simplicial" },
  omc = { by: "runtime omc", label: "omc 1.27 runtime" };
const INSTALLED: (PackageItem & {
  examplesList?: { name: string; description: string; app: string; appLabel: string }[];
})[] = [
  // an app's package (P9): first, under Your apps, with the app's mark
  {
    name: "julix",
    version: "0.4.0",
    update: "0.4.1",
    license: "MIT",
    examples: 3,
    addons: [
      { kind: "app", name: "julix", version: "0.4.0" },
      { kind: "example", name: "01-basics", version: "0.4.0" },
    ],
  },
  {
    name: "optimization",
    version: "0.2.0",
    license: "GPL-3.0-only",
    examples: 1,
    addons: [
      { kind: "julia-package", name: "JulixOptim", version: "0.1.0", goesTo: julia },
      { kind: "toolkit", name: "optimization", version: "0.1.1", goesTo: simplicial },
    ],
  },
  {
    name: "control",
    version: "0.3.0",
    update: "0.3.1",
    icon: ICON,
    license: "GPL-3.0-only",
    examples: 3,
    addons: [
      { kind: "julia-package", name: "ControlSystems", version: "1.10.2", goesTo: julia },
      { kind: "toolkit", name: "control", version: "0.3.0", goesTo: simplicial },
      { kind: "modelica-library", name: "PbControl", version: "0.3.0", goesTo: omc },
    ],
    examplesList: [
      { name: "lqr-cart", description: "An LQR on the cart-pole", app: "simplicial", appLabel: "Simplicial" },
      { name: "pid-tuning", description: "Tune a PID on a step", app: "julix", appLabel: "Julix" },
      { name: "servo", description: "A DC servo in Modelica", app: "articula", appLabel: "Articula" },
    ],
  },
  {
    name: "patio",
    version: "0.1.0",
    license: "Apache-2.0",
    addons: [{ kind: "ros2-node", name: "PatioBridge", state: "pending" }],
  },
  {
    name: "mytools",
    version: "0.3.0",
    license: "CC-BY-4.0 AND MIT",
    fromHub: { id: "h1", name: "Pump study" },
    addons: [
      { kind: "subsystem-library", name: "mytools", version: "0.3.0", goesTo: simplicial },
      { kind: "julia-package", name: "MyTools", version: "0.3.0", goesTo: julia },
    ],
  },
  // a hub whose name is longer than the row or the head has room for: it ends in an ellipsis, the whole name in the title
  {
    name: "thermal-presets",
    version: "0.2.0",
    license: "MIT",
    fromHub: { id: "h2", name: "Thermal systems laboratory pump characterisation campaign" },
    addons: [{ kind: "julia-package", name: "ThermalPresets", version: "0.2.0", goesTo: julia }],
  },
  // free only for non-commercial work: the badge says so, the whole value on hover
  {
    name: "blocks-for-arduino",
    version: "0.1.0",
    license: "LicenseRef-Paperboat-Simplicial-Toolkit-for-Arduino",
    addons: [{ kind: "toolkit", name: "blocks-for-arduino", version: "0.1.0", goesTo: simplicial }],
  },
  {
    name: "julixplot",
    version: "0.4.1",
    license: "MIT",
    pinnedBy: { app: "julix", label: "Julix", version: "0.9.2" },
    addons: [{ kind: "julia-package", name: "JulixPlot", version: "0.4.1", goesTo: julia }],
  },
];

function Page() {
  const [tab, setTab] = useState<PackageTab>((q.get("tab") as PackageTab) || "installed");
  const [pick, setPick] = useState(q.get("pkg") || "control");
  const p = INSTALLED.find((x) => x.name === pick) ?? INSTALLED[1];
  return (
    <div className="panel" style={{ display: "grid", gridTemplateColumns: "360px minmax(0, 1fr)", minHeight: 0 }}>
      <div style={{ borderRight: "1px solid var(--line)", overflow: "auto" }}>
        <div
          className="tabs"
          role="tablist"
          style={{
            display: "flex",
            gap: 4,
            padding: "0 12px",
            borderBottom: "1px solid var(--line)",
            height: 38,
            alignItems: "center",
          }}
        >
          {packageTabs({ installed: INSTALLED, waiting: 1 }).map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={t.id === tab}
              className="key quiet sm"
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.count !== undefined && <small> {t.count}</small>}
            </button>
          ))}
        </div>
        {tab === "developer" ? (
          <ToolkitCard
            title="Doctor"
            actions={
              <>
                <Key size="sm">Check again</Key>
                <Key size="sm" kind="primary">
                  Repair
                </Key>
              </>
            }
          >
            <DoctorList
              findings={[{ what: "julixplot 0.4.1 comes with Julix, but isn't installed", fix: "Repair installs it" }]}
              fixed={["adopted toolkit my-blocks (installed, not recorded)"]}
            />
          </ToolkitCard>
        ) : (
          <PackageList packages={INSTALLED} selected={p.name} onSelect={(x) => setPick(x.name)} />
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        <PackageHead
          pkg={p}
          tags={p.fromHub ? undefined : <Tag>paperboatlab · signed</Tag>}
          warning={p.fromHub ? <Tag>unverified</Tag> : undefined}
          actions={
            <>
              {p.update && (
                <Key kind="primary" icon="cloud-download">
                  Update to {p.update}
                </Key>
              )}
              <Key>Remove</Key>
            </>
          }
        />
        <div style={{ overflow: "auto", padding: "0 12px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
          {p.pinnedBy && (
            <ToolkitCard>
              <PinnedNote pkg={{ ...p, pinnedBy: p.pinnedBy }} />
            </ToolkitCard>
          )}
          <ToolkitCard title="Add-ons" count={p.addons.length}>
            <AddonTable addons={p.addons} />
          </ToolkitCard>
          <div style={{ display: "grid", gridTemplateColumns: p.examplesList ? "1fr 1fr" : "1fr", gap: 8 }}>
            {p.examplesList && (
              <ToolkitCard title="Examples" actions={<Tag>open read-only</Tag>}>
                {p.examplesList.map((e) => (
                  <ExampleRow
                    key={e.name}
                    example={e}
                    actions={
                      <>
                        <Key size="sm">Copy…</Key>
                        <Key size="sm">Open</Key>
                      </>
                    }
                  />
                ))}
              </ToolkitCard>
            )}
            <ToolkitCard title="Package" foot={p.update && `What's new in ${p.update}: a discrete LQR block`}>
              <PackageFacts
                rows={[
                  ["Pinned by", p.pinnedBy && `${p.pinnedBy.label} ${p.pinnedBy.version} · ${p.name} = ${p.version}`],
                  ["Needs", p.name === "control" && "optimization ^0.2 ✓ 0.2.0"],
                  [
                    "Source",
                    p.fromHub
                      ? `hub:${p.fromHub.name} packages/${p.name}`
                      : `index:paperboatlab ${p.name}@${p.version}`,
                  ], // a hub's: its folder, nobody checked it
                  ["Installed", p.fromHub ? "2026-12-06, when the hub opened" : "2026-12-02"],
                  ["Licence", <LicenceBadge key="licence" pkg={p} />],
                  [
                    "Used by",
                    <UsedBy
                      key="used-by"
                      apps={
                        p.pinnedBy
                          ? [{ app: "julix", label: "Julix" }]
                          : [
                              { app: "julix", label: "Julix" },
                              { app: "simplicial", label: "Simplicial" },
                              { app: "articula", label: "Articula" },
                            ]
                      }
                    />,
                  ],
                ]}
              />
            </ToolkitCard>
          </div>
        </div>
      </div>
    </div>
  );
}

function Demo() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  return (
    <div
      style={{
        padding: 10,
        height: "100vh",
        boxSizing: "border-box",
        display: "flex",
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "var(--size-sm)/1.45 var(--font-sans)",
      }}
    >
      <Page />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
