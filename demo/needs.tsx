// What a file needs and Make a package (`@paperboatlab/ui/packages`, paperboat#259): `npm run demo`, then open
// demo/needs.html. The NeedsNotice of a .pss (two needs: one to install, one unknown), of a .mo (one met beside two
// unmet, one an update), a need's states (installing, done, refused), and the Make dialog as an app opens it. &theme=dark.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { useTheme, type Theme } from "../src/theme.tsx";
import { MakePackageDialog, NeedsNotice, defaultLicence, type MakeFile, type NeedRow } from "../src/packages/index.ts";

const q = new URLSearchParams(location.search);
const need = (more: Partial<NeedRow>): NeedRow => ({ kind: "toolkit", name: "control", range: "^0.3.1", state: "missing", have: null, from: null, install: null, ...more });
const control = { package: "control", version: "0.3.1", update: false };

function Notices() {
  const [pss, setPss] = useState<NeedRow[]>([
    need({ install: control, sub: "toolkit · its blocks lqr, kalman" }),
    need({ name: "vision", range: "^0.1.0", state: "unknown", sub: "toolkit · its block camera" }),
  ]);
  const install = (n: NeedRow) => {
    setPss((rows) => rows.map((r) => (r === n ? { ...r, work: { state: "working", text: `installing ${n.install!.package} ${n.install!.version}: checking it fits…` } } : r)));
    setTimeout(() => setPss((rows) => rows.map((r) => (r.name === n.name ? { ...r, state: "ok", have: n.install!.version, work: { state: "done", text: `installed ${n.install!.version} · restarting the station…` } } : r))), 1500);
  };
  const mo: NeedRow[] = [
    need({ kind: "modelica-library", name: "Modelica", range: "4.0.0", state: "ok", have: "4.0.0", from: "", detail: "loaded (comes with omc)", sub: "Modelica library" }),
    need({ kind: "modelica-library", name: "Buildings", range: "10.0.0", install: { package: "buildings", version: "10.0.0", update: false }, sub: "Modelica library" }),
    need({ kind: "modelica-library", name: "IBPSA", range: "^3.0.0", state: "old", have: "2.1.0", install: { package: "ibpsa", version: "3.0.1", update: true }, sub: "Modelica library" }),
  ];
  const states: NeedRow[] = [
    need({ work: { state: "working", text: "installing control 0.3.1: checking it fits…" } }),
    need({ name: "optimization", range: "^0.2.0", state: "ok", have: "0.2.0", work: { state: "done", text: "installed 0.2.0" } }),
    need({ name: "mpc", range: "^0.1.0", work: { state: "failed", text: "can't be installed · ControlSystems 1.10 needs Polynomials 4; you have 3.2 (from mpc) · nothing was changed", why: "…" } }),
    need({ name: "big", range: "^0.2.0", state: "newer", have: "1.0.0" }),
  ];
  const nop = () => {};
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 1000 }}>
      <NeedsNotice title="lift-control.pss needs 2 packages." text="Their blocks stay as lost blocks until they are installed; installing restarts the station to load them."
        needs={pss} onInstall={install} onInstallAll={(all) => all.forEach(install)} onFind={nop} onHide={nop} />
      <NeedsNotice title="PumpStation.mo uses 2 libraries you don't have." text="Read from its uses() annotation. The model opens; it checks once they are loaded."
        needs={mo} onInstall={nop} onInstallAll={nop} onHide={nop} />
      <NeedsNotice title="A need's states" needs={states} onInstall={nop} onDetails={nop} onHide={nop} />
      <div style={{ width: 420 }}><NeedsNotice title="Narrow: lift-control.pss needs control." needs={[need({ install: control })]} onInstall={nop} onHide={nop} /></div>
    </div>
  );
}

function Make() {
  const [files, setFiles] = useState<MakeFile[]>([
    { path: "lib/level-controller.pss", takes: "Subsystems", chosen: true },
    { path: "lib/tank.pss", takes: "Subsystems", chosen: true },
    { path: "src/fit.jl", takes: "Julia package", chosen: true },
    { path: "data/flow.csv", takes: null, chosen: false },
  ]);
  const [name, setName] = useState("mytools");
  const [licence, setLicence] = useState(defaultLicence(["subsystem-library", "julia-package"]));
  const [where, setWhere] = useState<"hub" | "folder">("hub");
  const [now, setNow] = useState(true);
  return (
    <MakePackageDialog files={files} onToggle={(p) => setFiles((fs) => fs.map((f) => (f.path === p ? { ...f, chosen: !f.chosen } : f)))} onAddFiles={() => {}}
      name={name} onName={setName} licence={licence} onLicence={setLicence} hub="Pump study" where={where} onWhere={setWhere} folder="~/Packages" onPickFolder={() => {}}
      becomes={[{ goesTo: "Subsystems · Simplicial", name: `${name}/level-controller, ${name}/tank`, from: "2 .pss" }, { goesTo: "Julia package · julia", name: "MyTools", from: "fit.jl" }]}
      needs={[{ what: "control ^0.3.1", from: "from level-controller.pss" }]} installNow={now} onInstallNow={setNow} onMake={() => {}} onClose={() => {}} />
  );
}

function Demo() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  return (
    <div style={{ padding: 16, minHeight: "100vh", boxSizing: "border-box", background: "var(--surface-ground)", color: "var(--text)", font: "var(--size-sm)/1.45 var(--font-sans)" }}>
      {q.get("make") ? <Make /> : <Notices />}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><Demo /></StrictMode>);
