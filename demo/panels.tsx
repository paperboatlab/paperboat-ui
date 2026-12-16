// A side panel whose content follows the tab (Panel `contents`) and the tool bar over the main view (ToolBar), light
// beside dark: `npm run demo`, then open demo/panels.html. Every window is live: the tabs swap what the panel holds,
// each content keeps what is typed, folded and scrolled, the hide key closes it and the bar comes over the view.
import { type ReactNode, StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { ItemList } from "../src/controls/ItemList.tsx";
import { Key } from "../src/controls/Key.tsx";
import { Segmented } from "../src/controls/controls.tsx";
import { Panel, type PanelContent } from "../src/layout/Panel.tsx";
import { ToolBar } from "../src/layout/ToolBar.tsx";
import { Scope } from "../src/plot/scope/Scope.tsx";
import { useTheme } from "../src/theme/theme.tsx";

const TOOLS: [string, ReactNode][] = [
  ["Select", <path d="M5 3l9 5-4 1-2 4z" key="p" />],
  ["Line", <path d="M3 13 13 3" key="p" />],
  ["Rectangle", <rect x="2.5" y="4" width="11" height="8" rx="1" key="p" />],
  ["Ellipse", <ellipse cx="8" cy="8" rx="5.5" ry="4.5" key="p" />],
  ["Polygon", <path d="M8 3 13.5 12.5h-11z" key="p" />],
  ["Text", <path d="M3.5 4h9M8 4v9" key="p" />],
];

function Tools({ tool, onTool }: { tool: string; onTool: (t: string) => void }) {
  return TOOLS.map(([name, path]) => (
    <button
      key={name}
      type="button"
      className="key sm quiet round"
      aria-label={name}
      title={name}
      aria-pressed={tool === name}
      onClick={() => onTool(name)}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        aria-hidden="true"
      >
        {path}
      </svg>
    </button>
  ));
}

const SHAPES = ["LP", "Ellipse", "Line", "Rectangle", "Frame", "Ground", "Axis"];

function Run() {
  const buf = useMemo(() => {
    const times = Array.from({ length: 200 }, (_, i) => i / 40);
    return { times, values: times.map((t) => 1 - Math.exp(-t * 1.4) * Math.cos(t * 6)) };
  }, []);
  return (
    <div style={{ height: 200 }}>
      <Scope name="step" channels={[{ id: "y", label: "y", unit: "V", buf }]} version={1} live={false} settings={{}} />
    </div>
  );
}

function Window({ start = "icon", closed = false, width = 620 }: { start?: string; closed?: boolean; width?: number }) {
  const [tab, setTab] = useState(start);
  const [hidden, setHidden] = useState(closed);
  const [tool, setTool] = useState("Select");
  const [chosen, setChosen] = useState(["Ellipse"]);
  const contents: PanelContent[] = [
    {
      id: "icon",
      name: "Icon",
      icon: "edit",
      count: SHAPES.length,
      tools: <Key size="sm">Save</Key>,
      children: (
        <>
          <div
            style={{ display: "flex", flexWrap: "wrap", gap: 2, padding: "6px 8px" }}
            role="toolbar"
            aria-label="Draw"
          >
            <Tools tool={tool} onTool={setTool} />
          </div>
          <div style={{ padding: "0 6px 6px" }}>
            <ItemList
              label="Shapes"
              flush
              chosen={chosen}
              onChoose={setChosen}
              items={SHAPES.map((s) => ({ id: s, mark: s, name: s, sub: "80 × 80, ink" }))}
            />
          </div>
        </>
      ),
    },
    {
      id: "diagram",
      name: "Simulate",
      icon: "play",
      head: <span style={{ font: "var(--size-meta) var(--font-mono)", color: "var(--text-muted)" }}>StepTest</span>,
      tools: <Key size="sm">Run</Key>,
      children: (
        <div style={{ padding: 8, display: "grid", gap: 8 }}>
          <label style={{ display: "grid", gap: 4 }}>
            Stop time
            <input className="well sm" defaultValue="5 s" />
          </label>
          <details>
            <summary>Solver</summary>
            Dassl, tolerance 1e-6
          </details>
          <Run />
        </div>
      ),
    },
  ];
  return (
    <div style={{ display: "flex", gap: 8, width, height: 380 }}>
      <section className="panel" data-focus="" aria-label="Model" style={{ flex: 1 }}>
        <div className="panel-head">
          <b>LowPass</b>
          <span className="tools">
            <Segmented
              label="View"
              size="sm"
              value={tab}
              onChange={setTab}
              options={[
                { value: "diagram", label: "Diagram" },
                { value: "icon", label: "Icon" },
              ]}
            />
          </span>
        </div>
        <div className="panel-body" style={{ position: "relative", display: "grid", placeItems: "center" }}>
          <svg viewBox="0 0 100 100" width="70%" height="70%" aria-label="The model's icon" role="img" fill="none">
            <rect x="8" y="8" width="84" height="84" rx="8" stroke="var(--text)" strokeWidth="2" />
            <path d="M20 40h30l10 8 14 24" stroke="var(--accent)" strokeWidth="2.5" />
            <ellipse cx="52" cy="42" rx="10" ry="8" stroke="var(--danger)" strokeWidth="1.5" />
          </svg>
          {hidden && tab === "icon" && (
            <ToolBar label="Drawing tools">
              <Tools tool={tool} onTool={setTool} />
              <span className="sep" />
              <Key size="sm">Save</Key>
            </ToolBar>
          )}
        </div>
      </section>
      <Panel side="right" contents={contents} content={tab} hidden={hidden} onHidden={setHidden} width={260} />
    </div>
  );
}

function Column({ theme }: { theme: "theme-light" | "theme-dark" }) {
  return (
    <div
      className={theme}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 14,
        padding: 14,
        color: "var(--text)",
        background: "var(--surface-ground)",
      }}
    >
      {(
        [
          ["The Icon tab: its tools and shapes", <Window key="w" />],
          ["The Diagram tab: the panel holds Simulate", <Window key="w" start="diagram" />],
          ["Closed: the slim bar names what it holds, the tools stand over the view", <Window key="w" closed />],
          ["Closed, the Diagram tab: no bar", <Window key="w" closed start="diagram" />],
          ["Closed, a narrow view: the bar wraps", <Window key="w" closed width={290} />],
        ] as const
      ).map(([title, window]) => (
        <div key={title} style={{ display: "grid", gap: 4 }}>
          <b style={{ font: "600 var(--size-sm) var(--font-display)" }}>{title}</b>
          {window}
        </div>
      ))}
    </div>
  );
}

function Demo() {
  useTheme("light");
  return (
    <div style={{ display: "flex", flexWrap: "wrap", font: "var(--size-sm) var(--font-sans)" }}>
      <Column theme="theme-light" />
      <Column theme="theme-dark" />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
