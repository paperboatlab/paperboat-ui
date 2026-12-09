// Toolkits and their blocks (`@paperboatlab/ui/toolkits`): `npm run demo`, then open demo/toolkits.html. At the left the
// Launcher's Toolkits page (the list, one toolkit's head and cards); at the right Simplicial's block library (the
// toolkits grouped, a search, a section of cards each, a toolkit not installed). &theme=dark.
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { Tag } from "../src/controls/Pill.tsx";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import {
  BlockCard,
  BlockSearch,
  BlockSection,
  ToolkitBlocks,
  ToolkitCard,
  ToolkitHead,
  ToolkitList,
  ToolkitReadme,
  ToolkitRow,
  type Toolkit,
} from "../src/toolkits/index.ts";

const q = new URLSearchParams(location.search);
const REGISTRY: Toolkit[] = [
  {
    name: "base",
    kind: "base",
    installed: true,
    repo: "https://github.com/paperboatlab/simplicial.git",
    licence: "GPL-3.0",
    version: "0.1.0",
    description: "The eight packages every station can use: base, signal, math, board, step, string, group and list.",
    blocks: ["base/and", "base/compare", "base/number", "math/gain", "signal/sine"],
  },
  {
    name: "control",
    kind: "optional",
    installed: true,
    repo: "https://github.com/paperboatlab/simplicial-toolkit-control.git",
    licence: "GPL-3.0",
    version: "0.1.2",
    description: "Control blocks: pid, transfer functions, filters, lqr, observers and kalman, and per-step mpc.",
    blocks: [
      "control/pid",
      "control/integrator",
      "control/lag",
      "control/delay",
      "control/mpc",
      "control/transfer_fn",
      "control/state_space",
      "control/bode",
      "control/lqr",
      "control/kalman",
      "control/observer",
      "control/notch",
    ],
  },
  {
    name: "optimization",
    kind: "optional",
    installed: false,
    busy: "installing",
    repo: "https://github.com/paperboatlab/simplicial-toolkit-optimization.git",
    description: "Linear, quadratic and nonlinear programming blocks (OSQP, Ipopt).",
    blocks: ["qp", "lp", "nlp"],
  },
  {
    name: "opencv",
    kind: "optional",
    installed: false,
    repo: "https://github.com/paperboatlab/simplicial-toolkit-opencv.git",
    description: "Image processing blocks, view monitor, and image station object (OpenCV).",
    blocks: ["gray", "blur", "canny", "threshold"],
  },
];
const README = `<h1>simplicial-toolkit-control</h1><p>The optional control toolkit for <a href="https://paperboatlab.org">Paperboat</a>: PID and the clock dynamics, transfer functions and state space.</p><h2>Install</h2><pre><code>paperboat toolkit install control</code></pre>`;

function Launcher() {
  const [pick, setPick] = useState("control");
  const t = REGISTRY.find((x) => x.name === pick)!;
  return (
    <div className="panel" style={{ display: "grid", gridTemplateColumns: "300px minmax(0, 1fr)", minHeight: 0 }}>
      <div style={{ borderRight: "1px solid var(--line)", overflow: "auto" }}>
        <ToolkitList toolkits={REGISTRY} selected={pick} onSelect={(x) => setPick(x.name)} />
      </div>
      <div style={{ overflow: "auto", minHeight: 0 }}>
        <ToolkitHead
          toolkit={t}
          tags={<Tag>newest on release: 0.1.1</Tag>}
          actions={
            <>
              <Key icon="github">Repository</Key>
              {!t.installed && <Key kind="primary">Install</Key>}
            </>
          }
        />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "var(--gutter)",
            padding: "0 var(--panel-pad) var(--panel-pad)",
          }}
        >
          <ToolkitCard title="About" text={t.description} />
          <ToolkitCard
            title="Blocks"
            count={t.blocks?.length}
            foot={
              <>
                Offline: what the repository said on 28/11/2026
                <span className="detail-end">
                  <Key size="sm">Try again</Key>
                </span>
              </>
            }
          >
            <ToolkitBlocks blocks={t.blocks ?? []} />
          </ToolkitCard>
          <ToolkitCard
            title="From the repository"
            text="no answer from github.com"
            failed
            actions={<Key size="sm">Try again</Key>}
          />
          <ToolkitCard title="README">
            <ToolkitReadme
              html={README}
              base="https://github.com/paperboatlab/simplicial-toolkit-control/blob/HEAD/README.md"
            />
          </ToolkitCard>
        </div>
      </div>
    </div>
  );
}

const BLOCKS = [
  {
    name: "Gain",
    kind: "function",
    description: "Multiplies by k.",
    ports: "u → y",
    toolkit: "math",
    plate: "k",
    note: "2 on the Flow",
  },
  {
    name: "Sum",
    kind: "function",
    description: "Adds its inputs, each with its sign.",
    ports: "a, b → y",
    toolkit: "math",
    plate: "Σ",
  },
  {
    name: "Rad to Deg",
    kind: "function",
    description: "Radians in, degrees out.",
    ports: "u → y",
    toolkit: "math",
    plate: "°",
  },
  {
    name: "Sine wave",
    kind: "source",
    description: "A sine of the run's time: amplitude, frequency and phase.",
    ports: "– → y",
    toolkit: "signal",
    plate: "∿",
  },
  {
    name: "Step",
    kind: "source",
    description: "Steps from one value to another at a time.",
    ports: "– → y",
    toolkit: "signal",
    plate: "⌐",
  },
  {
    name: "PID",
    kind: "function",
    description: "Proportional, integral and derivative, with its limits.",
    ports: "r, y → u",
    toolkit: "control",
    plate: "PID",
  },
  {
    name: "Tank model",
    kind: "function",
    description: "Imported from Articula: the tank's level from its inflow.",
    ports: "q → h",
    toolkit: "mine",
    plate: "▭",
  },
  {
    name: "Kalman",
    kind: "function",
    description: "A steady state Kalman filter of a linear plant.",
    ports: "u, y → x̂",
    toolkit: "control",
    plate: "K",
  },
];
const LIBRARY: (Toolkit & { count?: number })[] = [
  { name: "math", kind: "built in", installed: true, group: "Built in" },
  { name: "signal", kind: "built in", installed: true, group: "Built in" },
  { name: "control", kind: "optional · 0.1.2", installed: true, group: "Installed" },
  // a toolkit with its own icon (Toolkit.art): the User toolkit's blocks, say (simplicial#82)
  {
    name: "mine",
    kind: "user",
    installed: true,
    group: "User toolkit",
    art: (
      <svg viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="6" fill="var(--accent)" />
        <path d="M5 8h6M8 5v6" stroke="var(--surface-raised)" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    name: "opencv",
    kind: "optional",
    installed: false,
    group: "Not installed",
    blocks: ["gray", "blur", "canny", "threshold"],
    repo: REGISTRY[3].repo,
    description: REGISTRY[3].description,
  },
];

function Library() {
  const [pick, setPick] = useState("");
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(0);
  const found = useMemo(
    () => BLOCKS.filter((b) => `${b.name} ${b.description}`.toLowerCase().includes(query.toLowerCase())),
    [query],
  );
  const t = LIBRARY.find((x) => x.name === pick);
  const shown = (name: string) => found.filter((b) => b.toolkit === name);
  let i = 0;
  const card = (b: (typeof BLOCKS)[number]) => {
    const n = i++;
    return (
      <BlockCard
        key={b.name}
        {...b}
        plate={<b>{b.plate}</b>}
        selected={n === sel}
        onClick={() => setSel(n)}
        draggable
      />
    );
  };
  return (
    <div className="panel" style={{ display: "grid", gridTemplateColumns: "240px minmax(0, 1fr)", minHeight: 0 }}>
      <div style={{ overflow: "auto", background: "var(--surface-sunken)" }}>
        <ToolkitList
          label="Toolkits"
          toolkits={LIBRARY}
          selected={pick}
          onSelect={(x) => setPick(x.name)}
          sub={(x) => (x.installed ? `${shown(x.name).length} blocks` : x.kind)}
          end={(x) => (x.installed ? null : undefined)}
          before={
            <ToolkitRow
              toolkit={{ name: "All", installed: true }}
              icon="search"
              sub={`${found.length} blocks`}
              end={null}
              selected={pick === ""}
              onSelect={() => setPick("")}
            />
          }
        />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, minHeight: 0 }}>
        <BlockSearch
          autoFocus
          value={query}
          onChange={setQuery}
          count={found.length}
          placeholder="Search names, descriptions, ports and params"
        />
        <div role="listbox" aria-label="Blocks" style={{ overflow: "auto", minHeight: 0 }}>
          {t && !t.installed ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--gutter)" }}>
              <ToolkitHead
                flush
                toolkit={t}
                tags={<Tag>not installed</Tag>}
                actions={
                  <Key size="sm" icon="extensions">
                    Toolkits…
                  </Key>
                }
              />
              <ToolkitCard
                title="About"
                text={t.description}
                foot={
                  <span>
                    Install it in Toolkits…, or with paperboat toolkit install {t.name}, then restart the station.
                  </span>
                }
              />
              <ToolkitCard title="Blocks" count={t.blocks?.length}>
                <ToolkitBlocks blocks={t.blocks ?? []} />
              </ToolkitCard>
            </div>
          ) : (
            (t ? [t] : LIBRARY.filter((x) => x.installed)).map(
              (x) =>
                shown(x.name).length > 0 && (
                  <BlockSection key={x.name} title={x.name} count={shown(x.name).length}>
                    {shown(x.name).map(card)}
                  </BlockSection>
                ),
            )
          )}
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
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
        gap: 10,
        padding: 10,
        height: "100vh",
        boxSizing: "border-box",
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "var(--size-sm)/1.45 var(--font-sans)",
      }}
    >
      <Launcher />
      <Library />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
