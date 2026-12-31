// What a file needs and Make a package (`@paperboatlab/ui/packages`, paperboat#259): `npm run demo`, then open
// demo/needs.html. The NeedsNotice of a .pss (two needs: one to install, one unknown; live through useNeeds), of a .mo
// (one met beside two unmet, one an update), of a hub (Install all from one), a need's states (installing, done,
// refused, a range it can't read); the Make dialog as an app opens it (?make=app), as the Launcher does
// (?make=launcher), with a name that is taken (?make=taken), one whose folder is there (?make=there), with a need that no
// package has (?make=alone) and for a shared hub's guest (?make=guest). ?guest=1: the notices as a guest reads them.
// &theme=dark.
import { StrictMode, useEffect, useRef, useState } from "react";
import { Key } from "../src/controls/Key.tsx";
import { Select } from "../src/controls/Select.tsx";
import { createRoot } from "react-dom/client";
import { MakePackage } from "../src/packages/MakePackage.tsx";
import "../src/tokens.css";
import "../src/ui.css";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import {
  MakePackageDialog,
  NeedsNotice,
  defaultLicence,
  useNeeds,
  type MakeFile,
  type NeedRow,
} from "../src/packages/index.ts";

const q = new URLSearchParams(location.search);
const need = (more: Partial<NeedRow>): NeedRow => ({
  kind: "toolkit",
  name: "control",
  range: "^0.3.1",
  state: "missing",
  have: null,
  from: null,
  install: null,
  ...more,
});
const control = { package: "control", version: "0.3.1", update: false };
const guest = q.has("guest");

function Notices() {
  // the .pss notice is live (useNeeds, paperboat-ui#221): Install runs a stand-in for 1.5 s, then the file is checked again
  const installed = useRef(false);
  const needs = useNeeds<NeedRow>({
    check: async () => [
      need({
        ...(installed.current ? { state: "ok", have: "0.3.1" } : { install: control }),
        sub: "toolkit · its blocks lqr, kalman",
      }),
      need({ name: "vision", range: "^0.1.0", state: "unknown", sub: "toolkit · its block camera" }),
    ],
    // ?plan=1: an install that updates other things asks first
    plan: q.has("plan")
      ? async () => ({
          updates: [{ name: "optimization", from: "0.2.0", to: "0.3.0" }],
          app_updates: [{ app: "simplicial", label: "Simplicial", from: "0.18.0", to: "0.19.0" }],
        })
      : undefined,
    install: async (_r, { line }) => {
      line("checking it fits…");
      await new Promise((ok) => setTimeout(ok, 1500));
      installed.current = true;
      return "installed 0.3.1 · restarting the station…";
    },
  });
  useEffect(() => needs.ask("lift-control.pss", undefined), []); // eslint-disable-line react-hooks/exhaustive-deps
  // ?plan=1 presses the first row's key, so that the question is there
  const first = needs.notices[0]?.rows.find((r) => r.install && !r.work);
  const pressed = useRef(false);
  useEffect(() => {
    if (!q.has("plan") || !first || pressed.current) return;
    pressed.current = true;
    void needs.install("lift-control.pss", [first]);
  });
  const pss = needs.notices[0]?.rows ?? [];
  const install = (n: NeedRow) => void needs.install("lift-control.pss", [n]);
  const mo: NeedRow[] = [
    need({
      kind: "modelica-library",
      name: "Modelica",
      range: "4.0.0",
      state: "ok",
      have: "4.0.0",
      from: "",
      detail: "loaded (comes with omc)",
      sub: "Modelica library",
    }),
    need({
      kind: "modelica-library",
      name: "Buildings",
      range: "10.0.0",
      install: { package: "buildings", version: "10.0.0", update: false },
      sub: "Modelica library",
    }),
    need({
      kind: "modelica-library",
      name: "IBPSA",
      range: "^3.0.0",
      state: "old",
      have: "2.1.0",
      install: { package: "ibpsa", version: "3.0.1", update: true },
      sub: "Modelica library",
    }),
  ];
  const states: NeedRow[] = [
    need({ work: { state: "working", text: "installing control 0.3.1: checking it fits…" } }),
    need({
      name: "optimization",
      range: "^0.2.0",
      state: "ok",
      have: "0.2.0",
      work: { state: "done", text: "installed 0.2.0" },
    }),
    need({
      name: "mpc",
      range: "^0.1.0",
      work: {
        state: "failed",
        text: "can't be installed · ControlSystems 1.10 needs Polynomials 4; you have 3.2 (from mpc) · nothing was changed",
        why: "…",
      },
    }),
    need({ name: "big", range: "^0.2.0", state: "newer", have: "1.0.0" }),
    need({
      kind: "modelica-library",
      name: "Buildings",
      range: "10.0.0",
      state: "newer",
      have: "10.1.0",
      sub: "Modelica library",
    }),
    need({
      name: "meshop",
      range: "^0.1",
      state: "unreadable",
      why: "'^0.1' isn't a range Paperboat reads",
      sub: "toolkit · its block mesh",
    }),
  ];
  const hub: NeedRow[] = [
    need({
      name: "optimization",
      range: "^0.2.0",
      install: { package: "optimization", version: "0.2.0", update: false },
      sub: "from paperboat-index",
    }),
    need({
      name: "mytools",
      range: "0.2.0",
      state: "ok",
      have: "0.2.0",
      from: "hub:Pump study",
      sub: "from this hub · packages/mytools",
      detail: "installed for you, from this hub",
    }),
  ];
  const nop = () => {};
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 1000 }}>
      {needs.offer}
      <NeedsNotice
        title="lift-control.pss needs 2 packages."
        text="Their blocks stay as lost blocks until they are installed; installing restarts the station to load them."
        needs={pss}
        onInstall={install}
        onInstallAll={(all) => void needs.install("lift-control.pss", all)}
        onFind={nop}
        onHide={() => needs.hide("lift-control.pss")}
        guest={guest}
      />
      <NeedsNotice
        title="PumpStation.mo uses 2 libraries you don't have."
        text="Read from its uses() annotation. The model opens; it checks once they are loaded."
        needs={mo}
        onInstall={nop}
        onInstallAll={nop}
        onHide={nop}
        guest={guest}
      />
      <NeedsNotice
        title="Pump study needs 2 packages."
        text="From its settings (hub.toml [packages]). Notes open; a cell that uses one runs once it is installed."
        needs={hub}
        onInstall={nop}
        onInstallAll={nop}
        allFrom={1}
        onHide={nop}
        guest={guest}
      />
      <NeedsNotice title="A need's states" needs={states} onInstall={nop} onDetails={nop} onHide={nop} />
      <div style={{ width: 420 }}>
        <NeedsNotice
          title="Narrow: lift-control.pss needs control."
          needs={[need({ install: control })]}
          onInstall={nop}
          onHide={nop}
        />
      </div>
    </div>
  );
}

function Make({ as }: { as: string }) {
  const launcher = as === "launcher";
  const [files, setFiles] = useState<MakeFile[]>(
    launcher
      ? [
          { path: "lib/level-controller.pss", takes: "Subsystems", chosen: true },
          { path: "lib/tank.pss", takes: "Subsystems", chosen: true },
          { path: "src/fit.jl", takes: "Julia package", chosen: true },
          { path: "models/Valve.mo", takes: "Modelica library", chosen: true },
          { path: "data/flow.csv", takes: null, chosen: false },
        ]
      : [
          { path: "level-controller.pss", takes: "Subsystems", chosen: true },
          { path: "tank.pss", takes: "Subsystems", chosen: true },
          ...(as === "guest"
            ? [{ path: "tank.runtime.toml", takes: null, chosen: false, why: "needs host permission" }]
            : []),
        ],
  );
  const [name, setName] = useState(as === "taken" ? "control" : "mytools");
  const kinds = launcher ? ["subsystem-library", "julia-package", "modelica-library"] : ["subsystem-library"];
  const [licence, setLicence] = useState(defaultLicence(kinds));
  const [where, setWhere] = useState<"hub" | "folder">("hub");
  const [now, setNow] = useState(true);
  const subsystems = {
    goesTo: "Subsystems · Simplicial",
    name: `${name}/level-controller, ${name}/tank`,
    from: "2 .pss",
  };
  return (
    <MakePackageDialog
      launcher={launcher}
      files={files}
      onToggle={(p) => setFiles((fs) => fs.map((f) => (f.path === p ? { ...f, chosen: !f.chosen } : f)))}
      from={
        launcher ? (
          <>
            <Select
              label="Hub"
              size="sm"
              value="pump"
              options={[{ value: "pump", label: "Pump study" }]}
              onChange={() => {}}
            />
            <Key size="sm" kind="quiet">
              Choose a folder…
            </Key>
          </>
        ) : undefined
      }
      onAddFiles={launcher ? undefined : () => {}}
      lead={
        launcher ? undefined : "From Simplicial: the subsystems you selected. Add files of other kinds if you like."
      }
      licenceHint={launcher ? undefined : "subsystems: CC-BY-4.0; free, always"}
      name={name}
      onName={setName}
      taken={as === "taken" && name === "control" ? "paperboat-index" : undefined}
      there={as === "there" && name === "mytools"}
      licence={licence}
      onLicence={setLicence}
      hub="Pump study"
      where={where}
      onWhere={setWhere}
      folder="~/Packages"
      onPickFolder={() => {}}
      becomes={
        launcher
          ? [
              subsystems,
              { goesTo: "Julia package · julia", name: "MyTools", from: "fit.jl" },
              { goesTo: "Modelica library · omc", name: "MyTools", from: "Valve.mo" },
            ]
          : [subsystems]
      }
      needs={[
        { what: "control ^0.3.1", from: "from level-controller.pss" },
        ...(as === "alone" ? [{ what: "lab-blocks ^0.1.0", from: "from tank.pss" }] : []),
      ]}
      unpackaged={
        as === "alone"
          ? [`${name} needs toolkit lab-blocks, which is in no package: who installs ${name} has to add it`]
          : undefined
      }
      installNow={now}
      onInstallNow={setNow}
      installWhy={as === "guest" ? "Only the host can install it." : undefined}
      folderWhy={as === "guest" ? "Only the host can choose another folder." : undefined}
      onMake={() => {}}
      onClose={() => {}}
    />
  );
}

function MakeSource() {
  const [picked, setPicked] = useState<"hub" | "folder">("hub");
  const root = picked === "hub" ? "/hubs/Pump study" : "/home/demo/work";
  const paths = picked === "hub" ? ["models/tank.pss", "models/valve.pss"] : ["tank.pss"];
  const hub = picked === "hub" ? "Pump study" : undefined;
  const calls = {
    make: async ({ name, files }: { name: string; files: string[] }) => ({
      name,
      folder: root + "/packages/" + name,
      files: files.map((file) => ({
        file: root + "/" + file,
        kind: "subsystem-library",
        label: "Subsystems",
        by: "app simplicial",
      })),
      addons: files.map((file) => ({ kind: "subsystem-library", name: name + "/" + file, files: [root + "/" + file] })),
    }),
    install: async () => 1,
    pack: async () => "packed",
    openPackages: async () => {},
  };
  return (
    <MakePackage
      paths={paths}
      root={root}
      hub={hub}
      source={
        <Select
          label="Source"
          size="sm"
          value={picked}
          options={[
            { value: "hub", label: "Pump study hub" },
            { value: "folder", label: "A local folder" },
          ]}
          onChange={(v) => setPicked(v as "hub" | "folder")}
        />
      }
      calls={calls}
      show={() => 1}
      pickFolder={async () => null}
      folderKey="demo.make.folder"
      onClose={() => {}}
    />
  );
}

function Demo() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  return (
    <div
      style={{
        padding: 16,
        minHeight: "100vh",
        boxSizing: "border-box",
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "var(--size-sm)/1.45 var(--font-sans)",
      }}
    >
      {q.get("make") === "source" ? <MakeSource /> : q.get("make") ? <Make as={q.get("make")!} /> : <Notices />}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
