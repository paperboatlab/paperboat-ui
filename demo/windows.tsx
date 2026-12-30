// The bigger windows laid out with their slots (dialogs/windowSlots.tsx): a list on the frame, the work in the bay, a
// side, the keys in the bar. `npm run demo`, then open demo/windows.html. ?theme=dark. Also the page
// framedWindowBrowser.test.ts drives (`window.at.show(name)`; `window.at.names`).
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/toolkits/toolkits.css";
import "./windows.css";
import { Segmented } from "../src/controls/controls.tsx";
import { Key } from "../src/controls/Key.tsx";
import { NumberField } from "../src/controls/NumberField.tsx";
import { Select } from "../src/controls/Select.tsx";
import { Dialog } from "../src/dialogs/Dialog.tsx";
import { DialogList, DialogSide, DialogWork } from "../src/dialogs/windowSlots.tsx";
import { DiffView } from "../src/diff/DiffView.tsx";
import { Panel } from "../src/layout/Panel.tsx";
import { SettingRow, SettingsSection } from "../src/settings/Settings.tsx";
import { BlockSearch } from "../src/toolkits/Blocks.tsx";
import { applyScale } from "../src/theme/scale.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";

const nothing = () => {};
const FILES = [
  "swing-up.md",
  "pendulum-model.md",
  "runs/energy-shaping.md",
  "runs/lqr-catch.md",
  "lab-log.md",
  "parts/encoder.md",
  "parts/driver.md",
  "report/results.md",
  "report/method.md",
  "hub.toml",
  "index.md",
  "todo.md",
];
const BLOCKS = [
  "Step",
  "Constant",
  "Sine",
  "Sum",
  "Gain",
  "Integrator",
  "Transfer function",
  "Saturation",
  "Mux",
  "PID",
];
const many = (n: number) => Array.from({ length: n }, (_, i) => `${FILES[i % FILES.length]} ${i + 1}`);

function Rows({ rows, chosen, onChoose }: { rows: string[]; chosen: string; onChoose: (r: string) => void }) {
  return rows.map((r) => (
    <button key={r} type="button" className="row" aria-current={r === chosen || undefined} onClick={() => onChoose(r)}>
      {r}
    </button>
  ));
}

/** A version to restore: the files it changes, the change of the one picked, and its one key. */
function Restore({ files, onClose }: { files: string[]; onClose: () => void }) {
  const [file, setFile] = useState(files[0]);
  return (
    <Dialog
      type="finder"
      title="Restore Furuta Lab"
      tags={["29 Dec, 14:05", "Ana"]}
      foot="The current version is kept; you can come back to it."
      mainKey={
        <Key kind="primary" onClick={onClose}>
          Restore this version
        </Key>
      }
      onClose={onClose}
    >
      <DialogList name="Changed" count={files.length}>
        <Rows rows={files} chosen={file} onChoose={setFile} />
      </DialogList>
      <DialogWork>
        <Panel name={file} showName={false} fill>
          <DiffView
            name={file}
            labels={{ before: "29 Dec, 14:05", after: "Current" }}
            before={
              "The arm swings up by energy shaping.\nIt is caught near the top.\nThe gain of the outer loop is 0.8."
            }
            after={
              "The arm swings up by energy shaping.\nIt is caught near the top.\nThe gain of the outer loop is 1.2."
            }
          />
        </Panel>
      </DialogWork>
    </Dialog>
  );
}

/** Blocks to search and pick: nothing to confirm, so no key. `slow`: they come a moment after the window. */
function Library({ slow, onClose }: { slow?: boolean; onClose: () => void }) {
  const [blocks, setBlocks] = useState(slow ? [] : BLOCKS);
  const [find, setFind] = useState("");
  useEffect(() => {
    if (!slow) return;
    const t = setTimeout(() => setBlocks(BLOCKS), 200);
    return () => clearTimeout(t);
  }, [slow]);
  const found = blocks.filter((b) => b.toLowerCase().includes(find.toLowerCase()));
  return (
    <Dialog type="finder" title="Block library" tags={[`${blocks.length} blocks`]} onClose={onClose}>
      <DialogList
        name="Toolkits"
        showName={false}
        find={
          <label className="well find">
            <input
              aria-label="Search blocks"
              placeholder="/ search blocks"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          </label>
        }
      >
        <Rows rows={["All", "Built in", "Control", "Vision"]} chosen="All" onChoose={nothing} />
      </DialogList>
      <DialogWork>
        <Panel name="All" count={`${found.length} blocks`}>
          <div className="cards">
            {found.map((b) => (
              <button key={b} type="button" className="key">
                {b}
              </button>
            ))}
          </div>
        </Panel>
      </DialogWork>
    </Dialog>
  );
}

/** A list of blocks under their search, which is the card's head. */
function Blocks({ onClose }: { onClose: () => void }) {
  const [find, setFind] = useState("");
  const found = BLOCKS.filter((b) => b.toLowerCase().includes(find.toLowerCase()));
  return (
    <Dialog type="finder" title="Add a block" tags={[`${BLOCKS.length} blocks`]} onClose={onClose}>
      <DialogList name="Toolkits" showName={false}>
        <Rows rows={["All", "Built in", "Control", "Vision"]} chosen="All" onChoose={nothing} />
      </DialogList>
      <DialogWork>
        <Panel
          name="Blocks"
          showName={false}
          fill
          head={<BlockSearch value={find} onChange={setFind} count={found.length} />}
        >
          <div className="cards">
            {found.map((b) => (
              <button key={b} type="button" className="key">
                {b}
              </button>
            ))}
          </div>
        </Panel>
      </DialogWork>
    </Dialog>
  );
}

/** Settings with pages, and one quiet key. */
function Values({ onClose }: { onClose: () => void }) {
  const pages = ["General", "Editor", "Shortcuts"];
  const [page, setPage] = useState(pages[0]);
  return (
    <Dialog type="finder" title="Settings" quietKey={<Key kind="quiet">Reset</Key>} onClose={onClose}>
      <DialogList name="Pages" showName={false}>
        <Rows rows={pages} chosen={page} onChoose={setPage} />
      </DialogList>
      <DialogWork>
        <Panel name={page}>
          <p>What this page holds.</p>
        </Panel>
      </DialogWork>
    </Dialog>
  );
}

/** A picture and its marks: the workbench takes the room there is. */
function Picture({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      type="workbench"
      title="Edit rig.png"
      tags={["1600 × 1200"]}
      mainKey={
        <Key kind="primary" onClick={onClose}>
          Save
        </Key>
      }
      onClose={onClose}
    >
      <DialogWork>
        <Panel
          name="Arrow"
          tools={
            <Key size="sm" kind="quiet">
              Crop
            </Key>
          }
        >
          <div className="picture">rig.png</div>
        </Panel>
      </DialogWork>
      <DialogSide name="Marks" count={2}>
        <Rows rows={["Arrow", "Text: the pendulum"]} chosen="Arrow" onChoose={nothing} />
      </DialogSide>
    </Dialog>
  );
}

const value = (label: string, was: string, unit = "") => (
  <>
    <label className="well">
      <input aria-label={label} defaultValue={was} />
    </label>
    <small className="unit">{unit}</small>
  </>
);

/** A sheet of values, as Run settings is: groups of rows in one card. */
function Sheet({ onClose }: { onClose: () => void }) {
  const [solver, setSolver] = useState("RK4");
  const [step, setStep] = useState(0);
  return (
    <Dialog
      type="sheet"
      title="Run settings"
      tags={["MotorStation"]}
      quietKey={<Key kind="quiet">Reset</Key>}
      onClose={onClose}
    >
      <SettingsSection title="Time">
        <SettingRow label="Length" hint="∞ runs until you stop it">
          <Key size="sm" kind="quiet" aria-label="Without an end">
            ∞
          </Key>
          {value("Length", "10", "s")}
        </SettingRow>
        <SettingRow
          label="Speed"
          changed="The station's: max"
          hint="max: as fast as it can, then you replay it on the timeline; else times real time, which also holds during a run"
        >
          {value("Speed", "1")}
        </SettingRow>
        <SettingRow label="Clock step" hint="How often blocks run and Scopes sample">
          {value("Clock step", "0.01", "s")}
        </SettingRow>
      </SettingsSection>
      <SettingsSection title="Output">
        <SettingRow label="Refine" hint="Points a Scope draws in each solver step">
          {value("Refine", "1")}
        </SettingRow>
        <SettingRow label="Output step" hint="0: at the solver's steps">
          <NumberField className="well" aria-label="Output step" value={step} onChange={setStep} />
          <small className="unit">s</small>
        </SettingRow>
      </SettingsSection>
      {/* a name of two lines over a list that scrolls, as an app's: the group is as high as the name, no higher */}
      <SettingsSection title="Signals to record">
        <div className="signals">
          <label>
            <input type="checkbox" defaultChecked /> theta
          </label>
        </div>
      </SettingsSection>
      <SettingsSection>
        <p className="settings-note">The last run had nothing for the solver to integrate.</p>
        <SettingRow label="Solver" hint="Fixed steps">
          <Select
            label="Solver"
            value={solver}
            onChange={setSolver}
            options={[
              {
                value: "RK4",
                label: "RK4",
                group: "Fixed step",
                about: "Classic fourth order, one step per clock step",
              },
              {
                value: "RK45",
                label: "RK45",
                group: "Adaptive",
                tag: "recommended",
                about: "As many steps as its tolerance asks for, for stiff systems and others alike",
              },
            ]}
          />
          <small className="unit" />
        </SettingRow>
        <SettingRow label="Late step" hint="A step that takes too long">
          <Segmented
            label="Late step"
            options={[
              { value: "count", label: "Count" },
              { value: "stop", label: "Stop" },
            ]}
            value="count"
            onChange={() => {}}
          />
        </SettingRow>
      </SettingsSection>
    </Dialog>
  );
}

const WINDOWS: Record<string, (onClose: () => void) => React.ReactNode> = {
  sheet: (onClose) => <Sheet onClose={onClose} />,
  restore: (onClose) => <Restore files={FILES} onClose={onClose} />,
  long: (onClose) => <Restore files={many(80)} onClose={onClose} />,
  library: (onClose) => <Library onClose={onClose} />,
  blocks: (onClose) => <Blocks onClose={onClose} />,
  slow: (onClose) => <Library slow onClose={onClose} />,
  values: (onClose) => <Values onClose={onClose} />,
  picture: (onClose) => <Picture onClose={onClose} />,
};

function App() {
  const [open, setOpen] = useState<string | null>(null);
  useTheme((new URLSearchParams(location.search).get("theme") as Theme) || "system");
  (window as never as { at: object }).at = { show: setOpen, names: Object.keys(WINDOWS), scale: applyScale };
  return (
    <div className="shown">
      {Object.keys(WINDOWS).map((name) => (
        <Key key={name} onClick={() => setOpen(name)}>
          {name}
        </Key>
      ))}
      {open && <div key={open}>{WINDOWS[open](() => setOpen(null))}</div>}
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
