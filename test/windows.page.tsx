// The page windowsBrowser.test.ts drives: every window the kit draws, each with more in it than fits in a low window
// (`window.at.show(name)`; `window.at.names`).
import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { useScreenshot } from "../src/annotate/Screenshot.tsx";
import { AskDialog } from "../src/dialogs/AskDialog.tsx";
import { Dialog } from "../src/dialogs/Dialog.tsx";
import { detailsAction } from "../src/feedback/details.ts";
import { Toasts } from "../src/feedback/Toasts.tsx";
import { TrashDialog } from "../src/files/Trash.tsx";
import { About } from "../src/help/About.tsx";
import { HelpWindow } from "../src/help/Help.tsx";
import { OpenFile, SaveFile } from "../src/hub/Hub.tsx";
import { HubWindow } from "../src/hub/HubWindow.tsx";
import { HubInvitationDialog } from "../src/hub/Invitation.tsx";
import type { HubPeopleState } from "../src/hub/useHubPeople.ts";
import { PackageOffer } from "../src/offers/PackageOffer.tsx";
import { MakePackageDialog } from "../src/packages/MakePackageDialog.tsx";
import { PackageWindow } from "../src/packages/PackageWindow.tsx";
import type { PbrClient } from "../src/pbr/client.ts";
import { SaveResults } from "../src/plot/SaveResults.tsx";
import { SettingRow, Settings, SettingsSection } from "../src/settings/Settings.tsx";
import { applyScale } from "../src/theme/scale.ts";
import { TransferDialog } from "../src/transfer/Transfer.tsx";
import { VariableEditor } from "../src/values/ValueTable.tsx";
import { Key } from "../src/controls/Key.tsx";
import { AccessEnded } from "../src/workspace/AccessEnded.tsx";
import { OtherPlace } from "../src/workspace/OtherPlace.tsx";
import { heardServer } from "../src/workspace/server.ts";
import { ServerGone } from "../src/workspace/ServerGone.tsx";
import { AskOpen, ChangedOnDisk, NotAHub, TypedPath, Unsaved } from "../src/workspace/Workspace.tsx";

const nothing = () => {};
const many = <T,>(n: number, of: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => of(i));
const WORDS = "A sentence long enough to wrap, about what this setting does to the next run of the model. ";
const hub = { id: "furuta", name: "Furuta Lab", place: "server" as const, path: "~/Hubs/Furuta Lab" };
const files = async () =>
  many(40, (i) => ({
    path: `models/pendulum-${i}-with-a-rather-long-name.pst`,
    name: `pendulum-${i}-with-a-rather-long-name.pst`,
    depth: 0,
    kind: "file" as const,
  }));
const people: HubPeopleState = {
  data: { people: [], invitations: [] } as unknown as HubPeopleState["data"],
  refresh: async () => undefined,
  actions: {
    invite: async () => ({
      id: "i1",
      link: "https://furuta-lab.example.ts.net/join#k7q2m9x4vd8h1c5t",
      many: false,
      may: "edit",
      looked: false,
    }),
    change: async () => undefined,
    takeBack: async () => undefined,
  } as unknown as HubPeopleState["actions"],
  held: new Set(),
  hold: nothing,
};
const pbr = {
  spool: () => ({}),
  find: async () => [],
} as unknown as PbrClient;

/** The screenshot's first window, opened by its command. */
function ShotAsk() {
  const { commands, element } = useScreenshot({ app: "malachite", asks: false });
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as it mounts
  useEffect(() => void commands[0].run(), []);
  return element;
}

/** The stopped app's window: its server answered as another one. */
function Stopped() {
  useEffect(() => {
    heardServer("windows", "one");
    heardServer("windows", "two");
  }, []);
  return <ServerGone app="Julix" url="windows" />;
}

/** A Toasts whose Details key was pressed. */
function Details() {
  useEffect(() => {
    detailsAction("The package couldn't be installed", many(60, (i) => `line ${i}: ${WORDS}`).join("\n"))[0].run();
  }, []);
  return <Toasts toasts={[]} onDismiss={nothing} />;
}

// a row with a short explanation, which stands beside its name wherever the card has 700 px
const clockStep = (
  <SettingsSection title="Time">
    <SettingRow label="Clock step" hint="How often blocks run">
      <label className="well">
        <input aria-label="Clock step" defaultValue="0.01" />
      </label>
    </SettingRow>
  </SettingsSection>
);

const WINDOWS: Record<string, () => ReactNode> = {
  runSettings: () => (
    <Dialog type="sheet" title="Run settings" onClose={nothing}>
      {clockStep}
    </Dialog>
  ),
  settingsRows: () => (
    <Settings app="Simplicial" pages={[{ id: "run", label: "Run", icon: "file", body: clockStep }]} onClose={nothing} />
  ),
  confirm: () => (
    <AskDialog
      ask={{ title: "Delete 12 files?", note: WORDS, ok: "Delete", danger: true, run: nothing }}
      onClose={nothing}
    />
  ),
  name: () => (
    <AskDialog
      ask={{ title: "New folder", label: "Name", ok: "Create", note: WORDS, run: nothing }}
      onClose={nothing}
    />
  ),
  offer: () => (
    <PackageOffer
      title="Install a package"
      question={WORDS}
      rows={many(20, (i) => [`Block ${i} of the set`, `control-${i}`] as const)}
      rowsLabel="What it adds"
      foot="From paperboatlab's index"
      ok="Install and open"
      onOk={nothing}
      onNo={nothing}
    />
  ),
  stopped: () => <Stopped />,
  accessEnded: () => <AccessEnded onClose={nothing} />,
  takenOut: () => (
    <AccessEnded
      by="Somebody With A Rather Long Name Indeed"
      keys={<Key kind="primary">Download draft</Key>}
      onClose={nothing}
    />
  ),
  otherPlace: () => (
    <OtherPlace
      app="Julix"
      own={{ kind: "folder", name: "fitting" }}
      open={{ kind: "hub", name: "Furuta Lab" }}
      files={many(6, (i) => `src/a-long-file-name-${i}.jl`)}
      onBack={async () => {}}
      onDiscard={nothing}
      text={() => ""}
    />
  ),
  askOpen: () => (
    <AskOpen
      what="a flow or a station"
      types={["psf", "pst"]}
      hubs={3}
      onLocal={nothing}
      onConnect={nothing}
      onClose={nothing}
    />
  ),
  notAHub: () => <NotAHub name="my-notes-from-the-lab" onMake={nothing} onOpenHub={nothing} onClose={nothing} />,
  unsaved: () => <Unsaved name="swing-up.md" onSave={nothing} onDiscard={nothing} onClose={nothing} />,
  changed: () => (
    <ChangedOnDisk name="swing-up.md" onLoad={nothing} onKeep={nothing} onNotNow={nothing}>
      <p>{WORDS}</p>
    </ChangedOnDisk>
  ),
  path: () => <TypedPath what="file" title="Open a script" ok="Open" onOpen={nothing} onClose={nothing} />,
  invitation: () => <HubInvitationDialog people={people} onClose={nothing} />,
  makePackage: () => (
    <MakePackageDialog
      files={many(14, (i) => ({ path: `control/lqr-with-a-long-name-${i}.pss`, takes: "Subsystem", chosen: true }))}
      onToggle={nothing}
      name="control"
      onName={nothing}
      becomes={many(8, (i) => ({
        goesTo: "Subsystems · Simplicial",
        name: `State feedback with a long name ${i}`,
        from: `lqr-${i}.pss`,
      }))}
      needs={[{ what: "control ^0.3.1", from: "lqr-0.pss" }]}
      licence="CC-BY-4.0"
      onLicence={nothing}
      where="folder"
      onWhere={nothing}
      folder="~/Paperboat/packages"
      onPickFolder={nothing}
      installNow
      onInstallNow={nothing}
      onMake={nothing}
      onClose={nothing}
    />
  ),
  saveResults: () => <SaveResults client={pbr} app="simplicial" name="pendulum" onSaved={nothing} onClose={nothing} />,
  about: () => (
    <About
      app="simplicial"
      role="Block diagrams that run on a board"
      version="0.17.1"
      paperboat="0.6.0"
      info="engine 0.17.1 · protocol 7 · 4a3d399"
      repo="paperboatlab/simplicial"
      credits={many(30, (i) => [`a library ${i}`, "what it is for", "MIT", "https://example.org"] as const)}
      onClose={nothing}
    />
  ),
  trash: () => (
    <TrashDialog
      list={many(40, (i) => ({
        id: String(i),
        path: `data/old-results-with-a-long-name-${i}.csv`,
        kind: "file" as const,
        time: "2026-12-03T09:00:00Z",
        actor: "Julix",
      }))}
      where="~/fitting"
      keep={30 * 86_400_000}
      onRestore={nothing}
      onDelete={nothing}
      onEmpty={nothing}
      onClose={nothing}
    />
  ),
  message: () => <Details />,
  valueText: () => (
    <VariableEditor name="controller" type="string" value={many(80, () => WORDS).join("\n")} onClose={nothing} />
  ),
  valueTable: () => (
    <VariableEditor name="K" type="matrix" value={many(40, (r) => many(12, (c) => r + c / 100))} onClose={nothing} />
  ),
  help: () => (
    <HelpWindow
      app="Simplicial"
      provider={{
        items: () =>
          many(40, (i) => ({
            id: `p${i}`,
            title: i === 1 ? "Saturation with anti-windup held" : `Saturation block ${i}`,
            summary: WORDS,
            kind: "block",
          })),
        page: (id) => ({ id, title: "Saturation", html: `<p>${WORDS}</p>`.repeat(40) }),
      }}
      onClose={nothing}
    />
  ),
  open: () => (
    <OpenFile
      what="a flow or a station"
      types={["psf", "pst"]}
      hub={hub}
      list={files}
      onOpen={nothing}
      onClose={nothing}
    />
  ),
  openFolders: () => (
    <OpenFile
      what="a flow or a station"
      types={["psf", "pst"]}
      hub={hub}
      list={async () => [
        { path: "flows", name: "flows", depth: 0, kind: "folder" as const },
        { path: "flows/swing-up.psf", name: "swing-up.psf", depth: 1, kind: "file" as const },
        { path: "stations", name: "stations", depth: 0, kind: "folder" as const },
        { path: "stations/furuta-rig.pst", name: "furuta-rig.pst", depth: 1, kind: "file" as const },
      ]}
      onOpen={nothing}
      onClose={nothing}
    />
  ),
  save: () => (
    <SaveFile
      what="the flow"
      types={["psf"]}
      hub={hub}
      list={files}
      name="swing-up-gains"
      onSave={async () => {}}
      onClose={nothing}
    />
  ),
  hubWindow: () => (
    <HubWindow
      name="Furuta Lab"
      where="shared hub"
      load={async () => ({
        holds: { notes: 24, runs: 16, models: 9, files: 60, bytes: 2_600_000 },
        fileTypes: { notes: 24, models: 9, runs: 16, media: 7, others: 4 },
        recent: many(20, (i) => ({
          path: `notes/swing-up-${i}.md`,
          modifiedAt: Date.now() - i * 60_000,
          category: "notes",
        })),
      })}
      onSignOut={nothing}
      onClose={nothing}
    />
  ),
  packages: () => (
    <PackageWindow title="Packages" tags={["Julia 1.11"]} onClose={nothing}>
      <div style={{ padding: 16 }}>
        {many(40, (i) => (
          <p key={i}>
            control-{i}: {WORDS}
          </p>
        ))}
      </div>
    </PackageWindow>
  ),
  settings: () => (
    <Settings
      app="Simplicial"
      pages={many(8, (p) => ({
        id: `p${p}`,
        label: `Page number ${p}`,
        icon: "file" as const,
        body: many(30, (i) => (
          <label key={i} className="set-row">
            <span className="sl">
              <b>Setting {i}</b>
              <small>{WORDS}</small>
            </span>
            <input className="well" aria-label={`Setting ${i}`} />
          </label>
        )),
      }))}
      onClose={nothing}
    />
  ),
  transfer: () => (
    <TransferDialog
      kinds={{
        export: many(14, (i) => ({
          id: `k${i}`,
          name: `Kind ${i}`,
          types: ["fmu", "pst"],
          line: WORDS,
          group: i < 7 ? "For Paperboat" : "Documents",
        })),
      }}
      subject="Lab.Tank"
      body={() => many(20, (i) => <p key={i}>{WORDS}</p>)}
      say={() => "Builds the model"}
      command={() => "paperboat pack stations/furuta-rig --board nucleo-f446re --port /dev/ttyACM0"}
      onRun={nothing}
      onClose={nothing}
    />
  ),
  screenshot: () => <ShotAsk />,
  workbench: () => (
    <Dialog
      type="workbench"
      title="Edit picture"
      onClose={nothing}
      actions={
        <>
          <button type="button" className="key">
            Cancel
          </button>
          <button type="button" className="key primary">
            Save
          </button>
        </>
      }
    >
      <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        <div style={{ height: 2000 }} />
      </div>
    </Dialog>
  ),
};

type Page = { at: { names: string[]; show: (name: string) => void; scale: typeof applyScale } };
const page = window as unknown as Page;

function Demo() {
  const [name, show] = useState("");
  page.at = { names: Object.keys(WINDOWS), show, scale: applyScale };
  return <div key={name}>{WINDOWS[name]?.()}</div>;
}
createRoot(document.getElementById("root")!).render(<Demo />);
