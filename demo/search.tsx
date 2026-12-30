// The search panel (Ctrl K): `npm run demo`, then open demo/search.html. Its rows are made up for this page: commands,
// some of which can't run yet, blocks with their drawings, files and a variable of a Furuta lab, another app, a package
// that isn't installed, the settings and a page of the guide. ?theme=dark, ?all (no first steps), ?rows=10000 (that many files more), ?quick (quick
// add at a point), ?insert (a note's insert menu on a line; ?plain: its rows with no sentence), ?low (quick add in the
// window's corner, the insert menu on a line at its foot), ?empty (the menus over an empty canvas).
// test/searchPanelBrowser.test.ts drives it.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/canvas/canvas.css";
import { BlockIcon } from "../src/canvas/BlockIcon.tsx";
import { EmptyCanvas } from "../src/canvas/EmptyCanvas.tsx";
import type { IconDef } from "../src/canvas/types.ts";
import { Search, type SearchItem } from "../src/commands/Search.tsx";
import { searchCommand, useShortcuts, type Command } from "../src/commands/commands.ts";
import { listItems, type ListRow } from "../src/commands/listItems.ts";
import { Key } from "../src/controls/Key.tsx";
import { MenuBar } from "../src/menus/MenuBar.tsx";
import { guideItems } from "../src/help/guideItems.ts";
import { settingItems } from "../src/settings/settingItems.ts";
import { writeStored } from "../src/settings/storage.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";

const q = new URLSearchParams(location.search);
const done = () => {};

type Block = {
  type: string;
  name: string;
  /** Its kind: the headings of quick add. */
  kind: string;
  says: string;
  other: string[];
  in: string[];
  out: string[];
  icon: IconDef;
};
const line = (p: [number, number][]) => ({ t: "line" as const, p });
const BLOCKS: Block[] = [
  {
    type: "sum",
    name: "Sum",
    kind: "Math",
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
    kind: "Math",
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
    kind: "Continuous",
    says: "The running sum of its input over time.",
    other: ["integrate", "accumulate", "1/s", "memory"],
    in: ["u"],
    out: ["y"],
    icon: { g: [{ t: "text", x: 50, y: 50, s: "1/s", size: 15, font: "mono" }] },
  },
  {
    type: "step",
    name: "Step",
    kind: "Sources",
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
    kind: "Sinks",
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
const block = (b: Block, group: string): SearchItem => ({
  id: `b:${b.type}`,
  label: b.name,
  alias: b.other,
  description: b.says,
  group,
  glyph: (
    <svg viewBox="0 0 64 56" width="22" height="20" aria-hidden="true">
      <BlockIcon icon={b.icon} type={b.type} />
    </svg>
  ),
  drawing: () => <Plate b={b} />,
  run: done,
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

// Paperboat's list: another app, its example, and a package that isn't installed
const row = (id: string, label: string, installed: boolean, more: Partial<ListRow> = {}): ListRow => ({
  id,
  kind: id.slice(0, id.indexOf(":")),
  label,
  installed,
  ...more,
});
// ?stopped: this computer has no CMake, which the package builds its blocks with
const STOPPED = q.has("stopped")
  ? { why: "toolkit control is built on this computer, and CMake isn't here: sudo dnf install cmake" }
  : {};
const LIST: ListRow[] = [
  row("app:julix", "Julix", true, { description: "Julia workbench: scripts, a console, variables and figures" }),
  row("example:julix/01-numerics", "01 Numerics", true, { app: "julix", description: "A damped pendulum." }),
  row("package:control", "control", false, {
    package: "control",
    description: "Filters, observers and tuning.",
    ...STOPPED,
  }),
  row("block:control/kalman", "Kalman filter", false, {
    package: "control",
    description: "The best estimate of a state from noisy measurements.",
    alias: ["state estimator", "sensor fusion"],
    ...STOPPED,
  }),
  row("block:control/anti_windup", "Anti-windup", false, {
    package: "control",
    description: "Holds an integrator while its output is at a limit.",
    alias: ["saturation", "limit", "windup"],
  }),
];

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
  // ?picked: a block is picked on the canvas; these are made for it, and one of them can't run
  ...(q.has("picked")
    ? [
        command("block.bypass", "Bypass", "Edit", {
          on: ["block"],
          shortcut: "Ctrl Shift Y",
          description: "Lets the signal through as if the picked blocks were not there.",
        }),
        command("block.comment", "Comment out", "Edit", {
          on: ["block"],
          shortcut: "Ctrl /",
          description: "Leaves the picked blocks out of the run.",
        }),
        command("block.subsystem", "Subsystem", "Edit", {
          on: ["block"],
          disabled: true,
          why: "Pick blocks in the same place.",
        }),
      ]
    : []),
  ...BLOCKS.map((b) => block(b, "Blocks")),
  file("swing_up.jl"),
  file("furuta.psf"),
  file("notes/Swing up.md"),
  { id: "v:theta", label: "theta", detail: "0.42 rad", group: "Variables", icon: "a-variables", run: done },
  ...listItems(LIST, {
    app: "demo",
    uses: {
      block: { is: "a block", verb: "add", doing: "Adding…", does: "adds the block", icon: "a-flow", run: done },
    },
    openApp: done,
    showApps: done,
    openExample: done,
    offerExample: done,
    install: done,
  }),
  ...settingItems([{ id: "general", label: "General" }], done),
  ...guideItems([{ page: "guides/kalman", title: "Filter noisy measurements", headings: ["Kalman filter"] }], done),
  { id: "help.docs", label: "Docs", menu: "Help", group: "Help", icon: "question", shortcut: "F1", run: done },
  // the rows of ?rows say in <body data-ran> which of them ran
  ...Array.from({ length: Number(q.get("rows") ?? 0) }, (_, i) => ({
    ...file(`data/run ${i} of the pendulum.csv`),
    run: () => void (document.body.dataset.ran = `run ${i}`),
  })),
];
// what quick add lists on the canvas: the blocks, by kind
const CANVAS = [...BLOCKS].sort((a, b) => a.kind.localeCompare(b.kind)).map((b) => block(b, b.kind));
// what a note's "/" menu lists
const NOTE: SearchItem[] = [
  ["Heading 1", "Basic", "heading-1", "A large title for a part of the note."],
  ["Bulleted list", "Basic", "list-unordered", "A list with a dot before each line."],
  ["Table", "Basic", "table", "Rows and columns of cells."],
  ["Julia cell", "Code", "lang-julia", "Code that runs, with what it gives under it."],
  ["Equation", "Code", "equation", "A formula written in LaTeX."],
  ["Picture", "Media", "file-media", "A picture from your files."],
].map(([label, group, icon, description]) => ({
  id: label,
  label,
  group,
  description: q.has("plain") ? undefined : description,
  icon: icon as SearchItem["icon"],
  run: done,
}));
// ?empty: an app's menus over an empty canvas
const EMPTY = q.has("empty");
const MENUS = [
  { id: "file", label: "File" },
  { id: "help", label: "Help" },
];
const entry = (id: string, label: string, menu: string, group: string, shortcut?: string): Command => ({
  id,
  label,
  menu,
  group,
  shortcut,
  run: done,
});
const COMMANDS = [
  entry("file.new", "New", "file", "new", "Ctrl N"),
  entry("file.open", "Open…", "file", "new", "Ctrl O"),
  entry("help.docs", "Docs", "help", "docs", "F1"),
  entry("help.report", "Report an issue…", "help", "docs"),
  entry("help.about", "About the app", "help", "about"),
];
const START = q.has("all") ? undefined : ["b:sum", "b:scope", "run.start", "help.docs"];
// ?used: what is chosen is kept; ?used=<id>,<id>: these were, the last of them now
const USED = q.get("used")?.split(",").filter(Boolean);
if (USED?.length)
  writeStored(
    "pb.search.demo",
    USED.map((id, i) => ({ id, at: Date.now() - (USED.length - i) * 60_000 })),
  );
const QUICK = q.has("quick");
const INSERT = q.has("insert");
// ?low: the cursor in the window's corner, the line at its foot
const LOW = q.has("low");
const AT = LOW ? { x: innerWidth, y: innerHeight } : { x: 180, y: 90 };
const LINE = LOW ? { top: innerHeight - 44, bottom: innerHeight - 24, left: 64 } : { top: 96, bottom: 116, left: 64 };

function Demo() {
  useTheme((q.get("theme") as Theme) || "light");
  const [open, setOpen] = useState(!EMPTY);
  const toggle = () => setOpen((o) => !o);
  // Search… is listed last here: the menu bar still puts it first
  const commands = [...COMMANDS, searchCommand(toggle)];
  useShortcuts(commands);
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
      {EMPTY ? (
        <>
          <MenuBar commands={commands} menus={MENUS} />
          <div style={{ position: "relative", height: "calc(100% - 48px)", marginTop: 12 }}>
            <EmptyCanvas />
          </div>
        </>
      ) : (
        <Key onClick={toggle}>Search…</Key>
      )}
      {INSERT && (
        <p style={{ position: "absolute", top: LINE.top, left: LINE.left, margin: 0 }}>
          The arm swings until the pendulum stands. /
        </p>
      )}
      {open && (
        <Search
          items={INSERT ? NOTE : QUICK ? CANVAS : ITEMS}
          {...(INSERT
            ? { line: LINE, action: "insert", placeholder: "Type to filter blocks" }
            : QUICK
              ? { at: AT, action: "add here", placeholder: "Add a block here" }
              : {
                  app: USED && "demo",
                  picked: q.has("picked") ? { kind: "block", name: "Gain" } : undefined,
                  start: START,
                  guide: done,
                })}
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
