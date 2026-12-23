// The search panel (Ctrl K): `npm run demo`, then open demo/search.html. Its rows are made up for this page: commands,
// some of which can't run yet, blocks with their drawings, files and a variable of a Furuta lab, and two blocks of a
// package that isn't installed. ?theme=dark, ?all (no first steps), ?rows=10000 (that many files more), ?quick (quick
// add at a point), ?insert (a note's insert menu on a line). test/searchPanelBrowser.test.ts drives it.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { BlockIcon } from "../src/canvas/BlockIcon.tsx";
import type { IconDef } from "../src/canvas/types.ts";
import { Search, type SearchItem } from "../src/commands/Search.tsx";
import { searchCommand, useShortcuts } from "../src/commands/commands.ts";
import { NOT_INSTALLED } from "../src/commands/panel.ts";
import { Key } from "../src/controls/Key.tsx";
import { useTheme, type Theme } from "../src/theme/theme.tsx";

const q = new URLSearchParams(location.search);
const done = () => {};

type Block = { type: string; name: string; says: string; other: string[]; in: string[]; out: string[]; icon: IconDef };
const line = (p: [number, number][]) => ({ t: "line" as const, p });
const BLOCKS: Block[] = [
  {
    type: "sum",
    name: "Sum",
    says: "Adds its inputs; a minus sign takes one away.",
    other: ["add", "plus", "subtract", "difference"],
    in: ["a", "b"],
    out: ["y"],
    icon: {
      g: [
        line([
          [30, 50],
          [70, 50],
        ]),
        line([
          [50, 25],
          [50, 75],
        ]),
      ],
    },
  },
  {
    type: "gain",
    name: "Gain",
    says: "Multiplies its input by a number.",
    other: ["multiply", "scale", "amplify", "times"],
    in: ["u"],
    out: ["y"],
    icon: {
      g: [
        {
          t: "poly",
          p: [
            [25, 15],
            [80, 50],
            [25, 85],
          ],
        },
      ],
    },
  },
  {
    type: "integrator",
    name: "Integrator",
    says: "The running sum of its input over time.",
    other: ["integrate", "accumulate", "1/s", "memory"],
    in: ["u"],
    out: ["y"],
    icon: { g: [{ t: "text", x: 50, y: 50, s: "1/s", size: 15, font: "mono" }] },
  },
  {
    type: "step",
    name: "Step",
    says: "A value that jumps once, at a time you set.",
    other: ["jump", "switch on", "source", "input"],
    in: [],
    out: ["y"],
    icon: {
      g: [
        line([
          [15, 75],
          [45, 75],
          [45, 25],
          [85, 25],
        ]),
      ],
    },
  },
  {
    type: "scope",
    name: "Scope",
    says: "Draws its signals over time.",
    other: ["plot", "graph", "show", "oscilloscope"],
    in: ["u"],
    out: [],
    icon: {
      g: [
        { t: "rect", x: 10, y: 15, w: 80, h: 70 },
        line([
          [20, 60],
          [35, 30],
          [50, 65],
          [65, 35],
          [80, 50],
        ]),
      ],
    },
  },
];

/** A block as on the canvas: its plate, its ports by name and its icon. */
function Plate({ b }: { b: Block }) {
  const port = (name: string, i: number, all: number, out: boolean) => {
    const y = (56 * (i + 1)) / (all + 1);
    return (
      <g key={name}>
        <path d={out ? `M64 ${y}h18` : `M-18 ${y}h18`} stroke="var(--line-ink)" />
        <circle cx={out ? 64 : 0} cy={y} r="3" fill="var(--text)" />
        <text x={out ? 86 : -22} y={y + 4} textAnchor={out ? "start" : "end"} fontSize="11" fill="var(--text-muted)">
          {name}
        </text>
      </g>
    );
  };
  return (
    <svg width="140" height="58" viewBox="-38 -1 140 58">
      <rect width="64" height="56" rx="8" fill="var(--surface-raised)" stroke="var(--line-strong)" />
      <BlockIcon icon={b.icon} type={b.type} />
      {b.in.map((n, i) => port(n, i, b.in.length, false))}
      {b.out.map((n, i) => port(n, i, b.out.length, true))}
    </svg>
  );
}

const command = (id: string, label: string, menu: string, more: Partial<SearchItem> = {}): SearchItem => ({
  id,
  label,
  menu,
  group: "Commands",
  run: done,
  ...more,
});
const file = (path: string): SearchItem => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return {
    id: `file:${path}`,
    label: name,
    detail: path.includes("/") ? path.slice(0, -name.length - 1) : undefined,
    group: "Files",
    icon: name.endsWith(".md") ? "markdown" : "file-code",
    run: done,
  };
};

const ITEMS: SearchItem[] = [
  command("file.new", "New", "File", { shortcut: "Ctrl N" }),
  command("file.open", "Open…", "File", { shortcut: "Ctrl O" }),
  command("file.save", "Save", "File", { shortcut: "Ctrl S" }),
  command("run.start", "Run", "Run", { shortcut: "Ctrl R", description: "Runs the model from the start." }),
  command("run.stop", "Stop", "Run", { disabled: true, why: "Nothing is running." }),
  command("run.save", "Save results…", "Run", {
    disabled: true,
    why: "There is no run to save yet.",
    first: "run.start",
  }),
  command("edit.delete", "Delete selection", "Edit", {
    shortcut: "Delete",
    alias: ["remove", "erase", "clear"],
    description: "Takes what is picked off the canvas.",
  }),
  command("edit.undo", "Undo", "Edit", { shortcut: "Ctrl Z", description: "Takes the last change back." }),
  command("run.toolkits", "Toolkits…", "Run", {
    alias: ["add-ons", "packages", "extensions"],
    description: "Adds blocks to the station from a package.",
  }),
  ...BLOCKS.map(
    (b): SearchItem => ({
      id: `b:${b.type}`,
      label: b.name,
      alias: b.other,
      description: b.says,
      group: "Blocks",
      glyph: (
        <svg viewBox="0 0 64 56" width="22" height="20" aria-hidden="true">
          <BlockIcon icon={b.icon} type={b.type} />
        </svg>
      ),
      drawing: () => <Plate b={b} />,
      run: done,
    }),
  ),
  file("swing_up.jl"),
  file("furuta.psf"),
  file("notes/Swing up.md"),
  { id: "v:theta", label: "theta", detail: "0.42 rad", group: "Variables", icon: "a-variables", run: done },
  {
    id: "kalman",
    label: "Kalman filter",
    detail: "package control",
    group: NOT_INSTALLED,
    description: "The best estimate of a state from noisy measurements.",
    alias: ["state estimator", "sensor fusion"],
    run: done,
  },
  {
    id: "anti-windup",
    label: "Anti-windup",
    detail: "package control",
    group: NOT_INSTALLED,
    description: "Holds an integrator while its output is at a limit.",
    alias: ["saturation", "limit", "windup"],
    run: done,
  },
  { id: "help.docs", label: "Docs", menu: "Help", group: "Help", icon: "question", shortcut: "F1", run: done },
  ...Array.from({ length: Number(q.get("rows") ?? 0) }, (_, i) => file(`data/run ${i} of the pendulum.csv`)),
];
// what a note's "/" menu lists
const NOTE: SearchItem[] = [
  ["Heading 1", "Basic", "heading-1"],
  ["Bulleted list", "Basic", "list-unordered"],
  ["Table", "Basic", "table"],
  ["Julia cell", "Code", "lang-julia"],
  ["Equation", "Code", "equation"],
  ["Picture", "Media", "file-media"],
].map(([label, group, icon]) => ({ id: label, label, group, icon: icon as SearchItem["icon"], run: done }));
const START = q.has("all") ? undefined : ["b:sum", "b:scope", "run.start", "help.docs"];
const QUICK = q.has("quick");
const INSERT = q.has("insert");

function Demo() {
  useTheme((q.get("theme") as Theme) || "light");
  const [open, setOpen] = useState(true);
  const toggle = () => setOpen((o) => !o);
  useShortcuts([searchCommand(toggle)]);
  return (
    <div
      style={{
        height: "100vh",
        padding: 16,
        boxSizing: "border-box",
        background: "var(--surface-panel)",
        font: "var(--size-sm) var(--font-sans)",
        color: "var(--text)",
      }}
    >
      <Key onClick={toggle}>Search…</Key>
      {INSERT && <p style={{ margin: "40px 48px" }}>The arm swings until the pendulum stands. /</p>}
      {open && (
        <Search
          items={INSERT ? NOTE : QUICK ? ITEMS.filter((it) => it.group === "Blocks") : ITEMS}
          {...(INSERT
            ? { line: { top: 96, bottom: 116, left: 64 }, action: "insert", placeholder: "Type to filter blocks" }
            : QUICK
              ? { at: { x: 180, y: 90 }, action: "add here", placeholder: "Add a block here" }
              : { start: START, guide: done })}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
