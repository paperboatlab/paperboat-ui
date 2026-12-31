// An example opened read-only (paperboat-ui#85): the banner at the top of a bay, and the shared fields
// editable beside read-only; a package's example (paperboat#296) and the offer to install one (?offer=1, or its key),
// a package offer's boxed look (?replace=1, Articula's offer of the Modelica Standard Library), and the offer of an
// example's app (?app-offer=1, with &paperboat=1 or &guest=1; &reopen=1 where the app can be closed and opened again,
// with &working=1 while it calculates).
// `npm run demo`, then open demo/example.html (?theme=dark&app=articula&scale=1.25).
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/canvas/canvas.css";
import { Banner } from "../src/feedback/Banner.tsx";
import { NoConnection } from "../src/feedback/NoConnection.tsx";
import { ExampleBanner } from "../src/offers/ExampleBanner.tsx";
import { WebPageBar } from "../src/offers/WebPageBar.tsx";
import { AppOffer } from "../src/offers/AppOffer.tsx";
import { ExampleOffer } from "../src/offers/ExampleOffer.tsx";
import { PackageOffer } from "../src/offers/PackageOffer.tsx";
import { Key } from "../src/controls/Key.tsx";
import { LiveStatus } from "../src/controls/LiveStatus.tsx";
import { RemoveKey } from "../src/controls/Key.tsx";
import { DraftKeys } from "../src/controls/DraftKeys.tsx";
import { NumberField } from "../src/controls/NumberField.tsx";
import { Panel } from "../src/layout/Panel.tsx";
import { Segmented, Switch } from "../src/controls/controls.tsx";
import { ParamRow } from "../src/canvas/ParamRow.tsx";
import { applyScale, isScale } from "../src/theme/scale.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import type { ParamDef, ParamValue } from "../src/canvas/types.ts";

const q = new URLSearchParams(location.search);
if (q.get("app")) document.documentElement.dataset.app = q.get("app")!;
const scale = Number(q.get("scale") ?? 1);
if (isScale(scale)) applyScale(scale);
const PARAMS: ParamDef[] = [
  { id: "k", type: "number", default: 2.5, unit: "N/m" },
  { id: "d", type: "number", default: 0.1 },
  { id: "on", type: "boolean", default: true },
  { id: "mode", type: "enum", default: "fast", options: ["fast", "exact"] },
  { id: "label", type: "string", default: "spring" },
  { id: "pin", type: "enum", default: "9", options: ["1", "3", "5", "9"] },
] as ParamDef[];
/** What an app says of a choice (ParamRow's `choice`): who has it, or why it can't be picked. */
const PINS: Record<string, { meta?: string; disabled?: boolean; why?: string }> = {
  "1": { disabled: true, why: "the line to the computer" },
  "3": { meta: "on Motor" },
};

function Fields({ readOnly }: { readOnly?: boolean }) {
  const [w, setW] = useState<"thin" | "normal" | "bold">("normal");
  const [on, setOn] = useState(true);
  const [x, setX] = useState(12);
  const [vals, setVals] = useState<Record<string, ParamValue>>({ d: { var: "damping" } as ParamValue });
  return (
    <Panel name={readOnly ? "Read-only" : "Editable"} count={readOnly ? "readOnly" : undefined}>
      <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
        <Segmented<typeof w>
          label="Weight"
          readOnly={readOnly}
          value={w}
          onChange={setW}
          options={[
            { value: "thin", label: "Thin" },
            { value: "normal", label: "Normal" },
            { value: "bold", label: "Bold" },
          ]}
        />
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Switch label="Show the grid" readOnly={readOnly} checked={on} onChange={setOn} /> Show the grid
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          x
          <span className="well sm" style={{ width: 90 }}>
            <NumberField aria-label="x" arrows={{ min: 0, max: 20 }} readOnly={readOnly} value={x} onChange={setX} />
          </span>
          <RemoveKey
            label="Remove x"
            disabled={readOnly}
            title={readOnly ? "Copy the example to change it" : undefined}
            onClick={() => {}}
          />
        </label>
        <div
          style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 12px", alignItems: "center" }}
          className="param-grid"
        >
          {PARAMS.map((def) => (
            <ParamRow
              key={def.id}
              def={def}
              readOnly={readOnly}
              value={vals[def.id]}
              computed={def.id === "d" ? "0.1" : undefined}
              choice={def.id === "pin" ? (o) => PINS[o] ?? {} : undefined}
              vars={def.id === "k" ? [{ name: "stiffness", type: "Float64", value: "2.5" }] : undefined}
              onChange={(v) => setVals((s) => ({ ...s, [def.id]: v }))}
            />
          ))}
        </div>
      </div>
    </Panel>
  );
}

function Example() {
  useTheme((q.get("theme") as Theme) || "light");
  const width = q.get("width");
  const [offer, setOffer] = useState(q.has("offer"));
  const [replace, setReplace] = useState(q.has("replace"));
  const [app, setApp] = useState(q.has("app-offer"));
  return (
    <div
      style={{
        padding: 14,
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "13px var(--font-sans)",
        minHeight: "100vh",
        boxSizing: "border-box",
        width: width ? `${width}px` : undefined,
      }}
    >
      <div className="bay" style={{ display: "flex", flexDirection: "column", gap: "var(--gutter)" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <LiveStatus status={{ joined: true, head: "not saved" }} onSave={() => {}} />
          <DraftKeys
            session={{
              path: "models/arm.mo",
              text: "model Arm end Arm;",
              status: () => ({ joined: true, head: "not saved" }),
            }}
            recovery={["model Arm end Arm;"]}
          />
        </div>
        <ExampleBanner name="03 Tank Loop" folder="~/Documents/paperboat" onCopy={() => {}} />
        <ExampleBanner name="02 Notebook" onCopy={() => {}} />
        <ExampleBanner name="Beam sizing" pkg="optimization 0.2.0" folder="~/work" onCopy={() => {}} />
        <WebPageBar path="site/index.html" onOpen={() => {}} />
        <Banner
          icon="trash"
          keys={
            <>
              <Key size="sm">Restore</Key>
              <Key size="sm">Save as…</Key>
              <Key size="sm">Download copy</Key>
            </>
          }
        >
          Moved to the trash
        </Banner>
        <NoConnection up={false} onTry={() => {}} />
        <div>
          <Key size="sm" onClick={() => setOffer(true)}>
            Open LQR cart…
          </Key>{" "}
          <Key size="sm" onClick={() => setReplace(true)}>
            Replace a library…
          </Key>{" "}
          <Key size="sm" onClick={() => setApp(true)}>
            Open Rover lander…
          </Key>
        </div>
        {app && (
          <AppOffer
            needs={{
              app: "simplicial",
              label: "Simplicial",
              needed: "0.19.0",
              have: "0.18.0",
              action: "update",
              example: "Rover lander",
              paperboat: q.has("paperboat") ? "0.22.0" : undefined,
            }}
            guest={q.has("guest")}
            inApp={q.has("reopen")}
            reopen={
              q.has("reopen")
                ? { self: true, ends: ["2 people are in Lab; what runs there ends."], working: q.has("working") }
                : undefined
            }
            paperboatKey="Update Paperboat"
            onOk={() => setApp(false)}
            onClose={() => setApp(false)}
          />
        )}
        {replace && (
          <PackageOffer
            boxed
            title="Use the index's Modelica Standard Library?"
            question={
              <>
                You have Modelica <b>4.1.0</b>. The index's package pins <b>4.1.0</b>, and it can't go in beside yours.
                Put it in place of yours?
              </>
            }
            rows={[
              ["Yours, removed", "Modelica 4.1.0+maint.om"],
              ["Package", "msl 4.1.0"],
              ["Modelica library", "Modelica 4.1.0"],
            ]}
            rowsLabel="What it removes and adds"
            foot="From paperboatlab's index"
            ok="Replace"
            no="Keep mine"
            onOk={() => setReplace(false)}
            onNo={() => setReplace(false)}
          />
        )}
        {offer && (
          <ExampleOffer
            name="LQR cart"
            pkg="optimization"
            version="0.2.0"
            index="paperboatlab"
            adapter={{ install: async () => {}, open: async () => {} }}
            onClose={() => setOffer(false)}
            adds={[
              { what: "Simplicial toolkit", name: "optimization" },
              { what: "Julia package", name: "JulixOptim" },
              { what: "Examples", name: "4" },
            ]}
          />
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--gutter)" }}>
          <Fields />
          <Fields readOnly />
        </div>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Example />
  </StrictMode>,
);
