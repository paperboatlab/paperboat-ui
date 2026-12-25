// A folder's Boards in an app's window (useFolderBoards, FolderBoard), on a server in memory (boardServer.ts):
// `npm run demo`, then open demo/folderBoards.html. `?app=runs` (the default): a model's runs, as Articula has them. A
// run, or all the picked ones, dragged out of the panel makes a card that keeps them; unpinned, it follows the model's
// newest run. `?app=figures`: a script's figures and variables, as Julix has them. A card follows the script's newest
// run; pinned, it keeps the run it shows. `?theme=dark`; `?boards=none` a folder without a Board, `?boards=scratch` a
// read-only one. folderBoardBrowser.test.ts opens this page: window.demo says what is there and drives it.
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "./folderBoards.css";
import {
  type BoardCards,
  BoardGone,
  BoardKey,
  BoardSwitch,
  type CardAt,
  FolderBoard,
  type FolderBoards,
  type FolderBoardsOptions,
  PinnedRun,
  textBoards,
  useFolderBoards,
} from "../src/board/index.ts";
import { BoardInvalid, boardFiles, fieldsOf, type KeptCard } from "../src/board/boardFile.js";
import { PictureCard, PictureCardGroup, useCardPicks } from "../src/controls/PictureCard.tsx";
import { Toasts, useToasts } from "../src/feedback/Toasts.tsx";
import { Panel } from "../src/layout/Panel.tsx";
import type { MenuEntry } from "../src/menus/Menu.tsx";
import { Instrument } from "../src/plot/Instrument.tsx";
import { DisplayInstrument } from "../src/plot/InstrumentFaces.tsx";
import { useTheme } from "../src/theme/theme.tsx";
import { type BoardServer, boardServer } from "./boardServer.ts";

const q = new URLSearchParams(location.search);
const RUNS_APP = q.get("app") !== "figures";
document.documentElement.dataset.app = RUNS_APP ? "articula" : "julix";

/** A run's curve: a motor's speed after a step, or a pendulum's angle, at `c`. */
type Curve = { times: number[]; values: number[] };
const curve = (f: (t: number) => number): Curve => {
  const times = Array.from({ length: 120 }, (_, i) => i / 20);
  return { times, values: times.map((t) => Math.round(f(t) * 1e4) / 1e4) };
};
const speed = (j: number) => curve((t) => 60 * (1 - Math.exp(-t / j)));
const angle = (c: number) => curve((t) => Math.exp(-c * t) * Math.cos(2.8 * t));
function Small({ of, color = "var(--text-muted)" }: { of: Curve; color?: string }) {
  const max = Math.max(...of.values.map(Math.abs)) || 1;
  const low = Math.min(...of.values) < 0 ? 2 : 1;
  const points = of.values.map((v, i) => `${2 + (i / 119) * 50},${19 + 17 * (low - 1 ? -v / max : 1 - (2 * v) / max)}`);
  return (
    <svg viewBox="0 0 54 38" aria-hidden="true">
      <polyline points={points.join(" ")} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
/** Curves in a card, the first in the first trace's colour; what run they are of, at the caption's end. */
function Curves({ name, detail, run, of }: { name: string; detail?: string; run: ReactNode; of: Curve[] }) {
  const all = of.flatMap((c) => c.values);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const y = (v: number) => 194 - ((v - low) / (high - low || 1)) * 188;
  return (
    <Instrument name={name} detail={detail} value={run} className="graph">
      <svg viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
        {of.map((c, i) => (
          <polyline
            // biome-ignore lint/suspicious/noArrayIndexKey: the curves of one card, in order
            key={i}
            className={`trace trace-${i}`}
            points={c.values.map((v, k) => `${(k / 119) * 400},${y(v)}`).join(" ")}
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
    </Instrument>
  );
}

// ---- an app of runs ----

type Run = { model: string; n: number; sub: string; time: string; curve: Curve };
/** A model's newest run, or (`pinned`: "3", "1,2") the runs it was dropped with. */
type RunCard = KeptCard & { model: string };
type RunPin = { runs: { n: number; sub: string; curve: Curve }[] };
type DraggedRuns = { model: string; runs: number[] };
const RUNS: Run[] = [
  { model: "Drive", n: 1, sub: "as the model", time: "14:20", curve: speed(1) },
  { model: "Drive", n: 2, sub: "J = 0.3", time: "14:26", curve: speed(2.4) },
  { model: "Drive", n: 3, sub: "J = 0.02", time: "14:28", curve: speed(0.3) },
];
const runsName = (runs: string) => (runs.includes(",") ? `Runs ${runs.replace(",", ", ")}` : `Run ${runs}`);
const runFiles = boardFiles<RunCard>({ keys: ["model"], read: (f) => ({ model: f.text("model", true) }) });
const readRunPin = (v: unknown): RunPin => {
  if (!Array.isArray((v as RunPin | null)?.runs)) throw new BoardInvalid("the pinned data: runs is missing");
  return v as RunPin;
};
const RUN_CARDS: BoardCards<RunCard, DraggedRuns> = {
  name: (c) => (c.pinned ? runsName(c.pinned) : "Newest run"),
  from: (c) => c.model,
  drag: {
    type: "application/x-demo-run",
    name: (d) => runsName(d.runs.join(",")),
    size: () => "L",
    card: (d) => ({ model: d.model, pinned: d.runs.join(",") }),
    there: (c, d) => c.model === d.model && c.pinned === d.runs.join(","),
    several: (d) => d.runs.length > 1,
  },
};

// ---- an app of figures ----

type FigureCard = KeptCard & { kind: "figure" | "plot" | "variable"; figure?: number; plot?: number; name?: string };
type FigurePin = { time: string; curves?: Curve[]; value?: number };
type DraggedFigure = { figure: number } | { variable: string };
/** A script's run: its figure of two plots, and a variable. */
type Shown = { time: string; plots: Curve[]; damping: number };
const SCRIPT: Shown[] = [
  { time: "14:02", plots: [angle(0.25), angle(0.5)], damping: 0.25 },
  { time: "14:09", plots: [angle(0.1), angle(0.3)], damping: 0.1 },
];
const figureFiles = boardFiles<FigureCard>({
  keys: ["kind", "figure", "plot", "name"],
  read(f) {
    const kind = f.oneOf("kind", ["figure", "plot", "variable"] as const) ?? f.fail("kind is missing");
    if (kind === "variable") return { kind, name: f.text("name", true) };
    const figure = f.whole("figure", 1);
    return kind === "plot" ? { kind, figure, plot: f.whole("plot", 1) } : { kind, figure };
  },
});
const readFigurePin = (v: unknown): FigurePin => {
  fieldsOf(v as Record<string, unknown>, "the pinned data").text("time", true);
  return v as FigurePin;
};
const FIGURE_CARDS: BoardCards<FigureCard, DraggedFigure> = {
  name: (c) =>
    c.kind === "variable" ? `${c.name}` : `Figure ${c.figure}${c.kind === "plot" ? ` · plot ${c.plot}` : ""}`,
  drag: {
    type: "application/x-demo-figure",
    name: (d) => ("variable" in d ? d.variable : `Figure ${d.figure}`),
    size: (d) => ("variable" in d ? "S" : "L"),
    card: (d) => ("variable" in d ? { kind: "variable", name: d.variable } : { kind: "figure", figure: d.figure }),
    there: (c, d) => "variable" in d && c.kind === "variable" && c.name === d.variable && !c.pinned,
  },
};

// ---- the window both have ----

const board = (name: string, cards: string) => `name = "${name}"\ncolumns = 6\n${cards}`;
const card = (fields: string) => `\n[[card]]\n${fields}\n`;
const FIRST: Record<string, string> = RUNS_APP
  ? {
      "compare-inertia": board(
        "Compare inertia",
        card('id = "c1"\nmodel = "Drive"\nsize = "L"\npinned = "1,2"') + card('id = "c2"\nmodel = "Drive"\nsize = "M"'),
      ),
      spare: board("Spare parts", ""),
    }
  : {
      "compare-damping": board(
        "Compare damping",
        card('id = "c1"\nkind = "figure"\nfigure = 1\nsize = "L"') +
          card('id = "c2"\nkind = "variable"\nname = "damping"\nsize = "S"') +
          card('id = "c3"\nkind = "variable"\nname = "mass"\nsize = "S"'),
      ),
      energy: board("Energy", card('id = "c1"\nkind = "variable"\nname = "damping"\nsize = "M"')),
    };
const folder = (root: string): BoardServer => {
  const made = boardServer(root === "/other" || q.get("boards") === "none" ? {} : FIRST, {
    dir: `${root}/boards`,
    scratch: q.get("boards") === "scratch",
  });
  if (q.has("down")) made.set({ down: true });
  if (RUNS_APP)
    made.pins.set("compare-inertia/c1", {
      runs: RUNS.slice(0, 2).map(({ n, sub, curve }) => ({ n, sub, curve })),
    } satisfies RunPin);
  return made;
};
const servers = new Map<string, BoardServer>();
const serverOf = (root: string) => servers.get(root) ?? servers.set(root, folder(root)).get(root)!;

type AnyBoards = Pick<FolderBoards<KeptCard, never, unknown>, "on" | "list" | "undo" | "unsent"> & {
  shown?: { file: string };
};
type Demo = {
  server: BoardServer;
  boards: AnyBoards;
  /** The model, or the script, runs again. */
  run: () => void;
  /** Another folder is opened. */
  open: (root: string) => void;
};
const demo = {} as Demo;
(window as unknown as { demo: Demo }).demo = demo;

/** The folder's Boards, on its server, with the page's notes. */
function useDemo<C extends KeptCard, D, P>(
  options: Pick<FolderBoardsOptions<C, D, P>, "app" | "cards" | "keep">,
  storeOf: (server: BoardServer) => FolderBoardsOptions<C, D, P>["store"],
) {
  const { toasts, show, dismiss } = useToasts();
  const [root, setRoot] = useState("/home/me/lab");
  // biome-ignore lint/correctness/useExhaustiveDependencies: a folder's store, once
  const store = useMemo(() => storeOf(serverOf(root)), [root]);
  const fail = (e: unknown) => show({ title: "Couldn't do that", detail: (e as Error).message, state: "failed" });
  const boards = useFolderBoards<C, D, P>({ ...options, store, root, show, fail });
  Object.assign(demo, { boards, open: setRoot, server: serverOf(root) } satisfies Partial<Demo>);
  return { boards, notes: <Toasts toasts={toasts} onDismiss={dismiss} /> };
}

/** The window: the bar with the Board key, the work and its panel, and the Board in their place. */
function Frame({
  boards,
  work,
  panel,
  board,
  notes,
}: {
  boards: { on: boolean; toggle: () => void };
  work: { name: string; body: ReactNode };
  panel: { name: string; body: ReactNode };
  board: ReactNode;
  notes: ReactNode;
}) {
  return (
    <div className="demo-window">
      <header className="demo-bar">
        <BoardKey on={boards.on} onToggle={boards.toggle} back={work.name} keys="Alt B" />
      </header>
      <BoardSwitch showBoard={boards.on} board={board}>
        <div className="demo-work">
          <Panel name={work.name}>{work.body}</Panel>
          <Panel name={panel.name}>{panel.body}</Panel>
        </div>
      </BoardSwitch>
      {notes}
    </div>
  );
}

/** As Articula: a card keeps the runs it was dropped with; unpinned, it follows the model's newest. */
function RunsApp() {
  const [runs, setRuns] = useState(RUNS);
  const [picked, setPicked] = useState<string[]>([]);
  const press = useCardPicks(picked, setPicked);
  const ids = runs.map((r) => String(r.n)).reverse();
  const newest = (model: string) => runs.filter((r) => r.model === model).at(-1);
  const kept = (names: string): RunPin => ({
    runs: names.split(",").flatMap((n) => runs.filter((r) => String(r.n) === n)),
  });
  const { boards, notes } = useDemo<RunCard, DraggedRuns, RunPin>(
    {
      app: "Articula",
      cards: RUN_CARDS,
      async keep(c) {
        const run = c.pinned ?? newest(c.model)?.n.toString();
        return run ? { run, pin: kept(run) } : null;
      },
    },
    (s) => textBoards(s.server, runFiles, readRunPin),
  );
  demo.run = () =>
    setRuns((all) => [
      ...all,
      { model: "Drive", n: all.length + 1, sub: "J = 0.15", time: "14:33", curve: speed(1.5) },
    ]);
  const face = (c: RunCard, { name, pin }: CardAt<RunPin>) => {
    if (c.pinned && pin === undefined) return <Instrument name={name} detail={c.model} />;
    const last = newest(c.model);
    const shown = c.pinned ? pin?.runs : last && [last];
    if (!shown) return <BoardGone name={name} detail={c.model} why="Its copy beside the Board is gone: unpin it" />;
    return (
      <Curves
        name={name}
        detail={c.model}
        run={c.pinned ? <PinnedRun>{runsName(c.pinned)}</PinnedRun> : runsName(String(last?.n))}
        of={shown.map((r) => r.curve)}
      />
    );
  };
  return (
    <Frame
      boards={boards}
      notes={notes}
      work={{
        name: "Drive",
        body: <pre className="demo-text">{"model Drive\n  Motor motor(J = 0.02);\nend Drive;"}</pre>,
      }}
      panel={{
        name: "Simulate",
        body: (
          <PictureCardGroup name="Drive" count={`${runs.length} runs`}>
            {[...runs].reverse().map((r) => {
              const id = String(r.n);
              const several = picked.length > 1 && picked.includes(id);
              return (
                <PictureCard
                  key={id}
                  picture={<Small of={r.curve} color={several ? `var(--series-${r.n})` : undefined} />}
                  paper
                  name={`Run ${id}`}
                  sub={r.sub}
                  time={r.time}
                  on={picked.includes(id)}
                  several={picked.length > 1}
                  onOpen={(how) => press(ids, id, how)}
                  onTick={() => press(ids, id, "toggle")}
                  onDragStart={(e) =>
                    boards.startDrag(
                      { model: r.model, runs: several ? picked.map(Number).sort((a, b) => a - b) : [r.n] },
                      e,
                    )
                  }
                />
              );
            })}
          </PictureCardGroup>
        ),
      }}
      board={
        <FolderBoard
          boards={boards}
          keptIn="boards"
          home="/home/me"
          copyHint="save the model in a folder of your own"
          backTo="Drive"
          face={face}
          canPin={(c) => !!newest(c.model)}
          pinTitle={(c, name, can) =>
            c.pinned
              ? `Pinned to ${runsName(c.pinned)}: unpin it to follow the newest run of ${c.model}`
              : can
                ? `Pin ${name}: keep this run when ${c.model} runs again`
                : `Nothing to pin: ${c.model} hasn't run`
          }
        />
      }
    />
  );
}

/** As Julix: a card follows its script's newest run; pinned, it keeps the one it shows. */
function FiguresApp() {
  const [runs, setRuns] = useState(SCRIPT.slice(0, 1));
  const now = runs[runs.length - 1];
  const { boards, notes } = useDemo<FigureCard, DraggedFigure, FigurePin>(
    {
      app: "Julix",
      cards: FIGURE_CARDS,
      keep: async (c) => ({
        run: now.time,
        pin: c.kind === "variable" ? { time: now.time, value: now.damping } : { time: now.time, curves: now.plots },
      }),
    },
    (s) => textBoards(s.server, figureFiles, readFigurePin),
  );
  demo.run = () => setRuns(SCRIPT);
  const [saved, setSaved] = useState(0);
  const face = (c: FigureCard, { name, pin, place }: CardAt<FigurePin>) => {
    if (c.pinned && pin === undefined) return <Instrument name={name} />;
    if (c.pinned && !pin) return <BoardGone name={name} why="Its copy beside the Board is gone: unpin it" />;
    if (c.kind === "variable") {
      if (c.name !== "damping")
        return <BoardGone name={name} why={`${c.name} is gone: run the script that makes it`} />;
      // this face takes words only
      const detail = pin ? `pinned ${pin.time}` : now.time;
      return <DisplayInstrument name={name} detail={detail} latest={pin ? pin.value : now.damping} size={place.size} />;
    }
    const plots = pin?.curves ?? now.plots;
    const run = pin ? <PinnedRun>{pin.time}</PinnedRun> : now.time;
    return <Curves name={name} run={run} of={c.plot ? [plots[c.plot - 1]] : plots} />;
  };
  const split = (c: FigureCard, name: string): MenuEntry => ({
    id: "card.split",
    label: "Split into separate plots",
    icon: "split-horizontal",
    meta: "2 cards",
    run: () =>
      void boards.split(
        c,
        [1, 2].map((plot) => ({ kind: "plot", figure: c.figure, plot })),
        { title: `${name} split into 2 plots`, state: "done" },
      ),
  });
  return (
    <Frame
      boards={boards}
      notes={notes}
      work={{
        name: "pendulum.jl",
        body: <pre className="demo-text">{"f(u) = -g / L * sin(u) - c * v\nlines(t, θ)"}</pre>,
      }}
      panel={{
        name: "Workspace",
        body: (
          <>
            <PictureCardGroup name="pendulum.jl" time={now.time} count="1 figure">
              <PictureCard
                picture={<Small of={now.plots[0]} />}
                paper
                name="Figure 1"
                sub="pendulum.jl"
                onOpen={() => {}}
                onDragStart={(e) => boards.startDrag({ figure: 1 }, e)}
              />
            </PictureCardGroup>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: a row to drag; the Board is filled by dragging alone */}
            <div className="demo-row" draggable onDragStart={(e) => boards.startDrag({ variable: "damping" }, e)}>
              <b>damping</b> <small>{now.damping}</small>
            </div>
          </>
        ),
      }}
      board={
        <FolderBoard
          boards={boards}
          keptIn=".julix/boards"
          home="/home/me"
          copyHint="Save board as… keeps a copy"
          backTo="pendulum.jl"
          face={face}
          canPin={(c) => c.kind !== "variable" || c.name === "damping"}
          pinTitle={(c, name, can) =>
            c.pinned
              ? `Pinned to the run of ${c.pinned}: unpin ${name} to follow the script again`
              : can
                ? `Pin ${name}: keep this run when the script runs again`
                : `Nothing to pin: ${name} isn't there now`
          }
          cardMenu={(c, { name }) => ({ first: c.kind === "figure" ? [split(c, name)] : [] })}
          boardMenu={[
            {
              id: "board.save",
              label: "Save board as…",
              icon: "file-results",
              meta: `${saved}`,
              run: () => setSaved(saved + 1),
            },
          ]}
        />
      }
    />
  );
}

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  useEffect(() => {
    document.body.dataset.ready = "true";
  }, []);
  return RUNS_APP ? <RunsApp /> : <FiguresApp />;
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
