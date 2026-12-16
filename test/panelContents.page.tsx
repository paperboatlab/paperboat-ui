// The page panelContentsBrowser.test.ts drives: a main view whose tabs choose what the panel beside it holds (Icon or
// Simulate), each content with what it can lose (scroll, typed text, a fold, a counter, a plot, a graph, a 3D view,
// keys of its own). ?one=1 gives the panel one content the old way.
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { useCanvasHotkeys } from "../src/canvas/canvasHotkeys.ts";
import { useShortcuts } from "../src/commands/commands.ts";
import { Key } from "../src/controls/Key.tsx";
import { Select } from "../src/controls/Select.tsx";
import { NoteGraph } from "../src/graph/NoteGraph.tsx";
import { Panel, type PanelContent } from "../src/layout/Panel.tsx";
import { usePanelShown } from "../src/layout/panelShown.ts";
import { ToolBar } from "../src/layout/ToolBar.tsx";
import { Scope } from "../src/plot/scope/Scope.tsx";
import { SceneView } from "../src/stage/SceneView.tsx";

declare global {
  interface Window {
    state: { keys: string[]; width: number; hidden: boolean; mounts: number; draws: Record<string, number> };
    panelUi: (patch: Partial<Ui>) => void;
  }
}
type Ui = { content: string; hidden: boolean; overlay: boolean; width: number; gone: boolean };
window.state = { keys: [], width: 300, hidden: false, mounts: 0, draws: {} };

// what draws on a canvas, counted by the canvas's holder
const count = (el: Element | null | undefined) => {
  const at = el?.closest("[data-draws]")?.getAttribute("data-draws");
  if (at) window.state.draws[at] = (window.state.draws[at] ?? 0) + 1;
};
const clearRect = CanvasRenderingContext2D.prototype.clearRect;
CanvasRenderingContext2D.prototype.clearRect = function (...args) {
  count(this.canvas as HTMLCanvasElement);
  clearRect.apply(this, args);
};
const clear = WebGL2RenderingContext.prototype.clear;
WebGL2RenderingContext.prototype.clear = function (mask) {
  count(this.canvas as HTMLCanvasElement);
  clear.call(this, mask);
};

// a machine with no WebGL has no 3D view to watch
const webgl = !!document.createElement("canvas").getContext("webgl2");

/** A content's own window keys, by every hook the kit has for them. */
function Keys({ of }: { of: string }) {
  const shown = usePanelShown();
  useShortcuts([
    {
      id: `${of}-run`,
      label: "Run",
      menu: "run",
      group: "run",
      chord: { key: "j", ctrl: true },
      run: () => window.state.keys.push(`${of} run`),
    },
  ]);
  useCanvasHotkeys({ onInsert: () => window.state.keys.push(`${of} insert`) });
  return <output data-shown={of}>{String(shown)}</output>;
}

function Body({ of }: { of: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    window.state.mounts++;
  }, []);
  return (
    <>
      <input aria-label={`${of} field`} />
      <button type="button" onClick={() => setN(n + 1)}>{`${of} count ${n}`}</button>
      <details>
        <summary>{`${of} fold`}</summary>
        folded
      </details>
      <Select
        label={`${of} pick`}
        value="a"
        onChange={() => {}}
        options={[
          { value: "a", label: "A" },
          { value: "b", label: "B" },
        ]}
      />
      <Keys of={of} />
      <div data-inner={of} style={{ height: 60, overflow: "auto" }}>
        <div style={{ height: 300 }}>{of} list</div>
      </div>
      <div style={{ height: 900 }}>{of} rows</div>
    </>
  );
}

/** A live run: its samples keep coming, as a simulation's do. */
function Run() {
  const data = useMemo(() => ({ times: [0], values: [0] }), []);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      const t = data.times.length / 20;
      data.times.push(t);
      data.values.push(Math.sin(t));
      setVersion((v) => v + 1);
    }, 30);
    return () => clearInterval(id);
  }, [data]);
  return (
    <div data-draws="scope" style={{ height: 220 }}>
      <Scope
        name="run"
        channels={[{ id: "u", label: "u", unit: "V", buf: data }]}
        version={version}
        live
        settings={{}}
      />
    </div>
  );
}

const graph = {
  nodes: ["a", "b", "c", "d"].map((id) => ({ id, label: id })),
  links: [
    { source: "a", target: "b" },
    { source: "b", target: "c" },
    { source: "c", target: "d" },
  ],
};

function App() {
  const one = new URLSearchParams(location.search).has("one");
  const [ui, setUi] = useState<Ui>({ content: "icon", hidden: false, overlay: false, width: 300, gone: false });
  window.panelUi = (patch) => setUi((u) => ({ ...u, ...patch }));
  window.state.width = ui.width;
  window.state.hidden = ui.hidden;
  const contents: PanelContent[] = [
    {
      id: "icon",
      name: "Icon",
      icon: "edit",
      count: "5",
      help: "icon-help",
      tools: <Key size="sm" kind="quiet" round icon="copy" label="Copy icon" />,
      children: (
        <>
          <Body of="icon" />
        </>
      ),
    },
    {
      id: "sim",
      name: "Simulate",
      icon: "play",
      head: <button type="button">StepTest</button>,
      children: (
        <>
          <Run />
          <div data-draws="graph" style={{ height: 160 }}>
            <NoteGraph nodes={graph.nodes} links={graph.links} ariaLabel="links" onOpen={() => {}} />
          </div>
          {webgl && (
            <div data-draws="scene" style={{ height: 160 }}>
              <SceneView entities={{}} view={{ mode: "3d" }} grid={false} />
            </div>
          )}
          <Body of="sim" />
        </>
      ),
    },
  ];
  const frame = {
    side: "right" as const,
    hidden: ui.hidden,
    overlay: ui.overlay,
    width: ui.width,
    onWidth: (width: number) => setUi((u) => ({ ...u, width })),
    onHidden: (hidden: boolean) => setUi((u) => ({ ...u, hidden })),
  };
  return (
    <div className="bay" style={{ display: "flex", gap: 8, height: "100vh", boxSizing: "border-box" }}>
      <section className="panel" data-focus="" style={{ flex: 1, position: "relative" }} aria-label="Model">
        <div className="panel-head">
          <button type="button" id="to-icon" onClick={() => window.panelUi({ content: "icon" })}>
            Icon view
          </button>
          <button type="button" id="to-sim" onClick={() => window.panelUi({ content: "sim" })}>
            Diagram view
          </button>
        </div>
        <div className="panel-body" id="view" style={{ position: "relative" }}>
          {ui.hidden && !ui.overlay && (
            <ToolBar label="Drawing tools">
              {(["move", "edit", "outline", "circle-slash", "remove", "play"] as const).map((icon) => (
                <Key key={icon} size="sm" kind="quiet" round icon={icon} label={icon} />
              ))}
              <span className="sep" />
              <Key size="sm">Save</Key>
            </ToolBar>
          )}
        </div>
      </section>
      {one ? (
        <Panel {...frame} name="Icon" icon="edit" count="5">
          <Body of="one" />
        </Panel>
      ) : (
        <Panel {...frame} contents={ui.gone ? contents.slice(1) : contents} content={ui.content} />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
