// The Board (@paperboatlab/ui/board, julix#224 stage 1; the round 5 mockup julix-figure-board-5c99). `npm run demo`,
// then open demo/board.html (?theme=dark). Six Boards:
// - #instruments, as Simplicial shows its instruments: readouts, a lamp and a plot, a label with a live value, a
//   section and a rule, Arrange; nothing removable, no drop target (both off unless an app turns them on);
// - #figures, as Julix will show figures and variables: cards removable (× with the card's own keys on hover or focus
//   and in Arrange, Delete, then a note with Undo) and resizable (sizes, and the corner to any span); a drop target
//   for the rows beside it (the cells the card will take light up; a note with Show and Undo after the drop, Show
//   playing the landing); two Boards as tabs that a drag passing over switches, the second with a card whose figure
//   is gone (BoardGone); its keys at least 32 px across (`touch`, off with ?touch=0);
// - #switch, the Board in place of a view and back (the Board key): a cross-fade, the leaving view to 98.5%;
// - #empty, an empty Board;
// - #dials, Simplicial's controls and dials (Slider, Knob, Gauge, Level), worked while it runs;
// - #small, figures and Scopes on S and M cards, their names on one line (NamesLine).
// boardBrowser.test.ts and scripts/board-example.ts open this page: window.board says what the Boards did and drives
// them.
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "./boardDemo.css";
import {
  ArrangeKey,
  Board,
  type BoardCard,
  type BoardLayout,
  BoardGone,
  BoardSwitch,
  BoardTabs,
  boardTabs,
  placeCard,
  type Placed,
  type Removed,
} from "../src/board/index.ts";
import { Key } from "../src/controls/Key.tsx";
import { Toasts, useToasts } from "../src/feedback/Toasts.tsx";
import { Panel } from "../src/layout/Panel.tsx";
import { Plot2D } from "../src/plot/Plot2D.tsx";
import { Scope } from "../src/plot/scope/index.ts";
import {
  DisplayInstrument,
  GaugeInstrument,
  GraphInstrument,
  KnobInstrument,
  LampInstrument,
  LevelInstrument,
  SliderInstrument,
} from "../src/plot/InstrumentFaces.tsx";
import { useTheme } from "../src/theme/theme.tsx";

const q = new URLSearchParams(location.search);
// the app's accent: Julix's unless ?app= says (the tests' page has none of its own)
document.documentElement.dataset.app = q.get("app") ?? document.documentElement.dataset.app ?? "julix";

type Card = BoardCard & { kind: "number" | "plot" | "lamp" | "gone"; detail: string; series?: number };

/** A run's samples: a damped pendulum's angle, at damping `c`. */
const run = (c: number, n = 160) => {
  const times = new Float64Array(n),
    values = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 10;
    times[i] = t;
    values[i] = Math.exp(-c * t) * Math.cos(2.8 * t);
  }
  return { times, values };
};
const RUNS = [run(0.25), run(0.1), run(0.5)];

function face(p: Placed, c: Card) {
  const name = c.name ?? p.block;
  if (c.kind === "gone") return <BoardGone name={name} detail={c.detail} why={`${name} is no longer in pendulum.jl`} />;
  if (c.kind === "lamp") return <LampInstrument name={name} detail={c.detail} on word="on" />;
  if (c.kind === "plot")
    return (
      <GraphInstrument
        name={name}
        detail={c.detail}
        unit="rad"
        channels={[{ id: name, label: name, buf: RUNS[c.series ?? 0] }]}
      />
    );
  const buf = RUNS[c.series ?? 0];
  return <DisplayInstrument name={name} detail={c.detail} latest={buf.values[buf.values.length - 1]} size={p.size} />;
}

// ---- as Simplicial: instruments, decorations, Arrange ----

const INSTRUMENTS: Record<string, Card> = {
  position: { kind: "number", detail: "cart.x", size: "compact", order: 0 },
  speed: { kind: "number", detail: "cart.v", size: "compact", order: 0, series: 1 },
  limit: { kind: "lamp", detail: "> 0.5", size: "compact", order: 0 },
  angle: { kind: "plot", detail: "pole.θ", resizable: true, order: 2 },
  damped: { kind: "plot", detail: "pole.θ, c = 0.5", resizable: true, order: 2, series: 2 },
};
const INSTRUMENTS_LAYOUT: BoardLayout = {
  columns: 6,
  instruments: [
    { block: "position", at: [0, 1] },
    { block: "speed", at: [1, 1] },
    { block: "angle", size: "large", at: [2, 1] },
  ],
  decorations: [
    { kind: "label", text: "Cart at {position:.2f} m", at: [0, 0], span: [2, 1] },
    { kind: "section", text: "The pole", at: [2, 1], span: [2, 2] },
    { kind: "hline", at: [0, 3], span: 6 },
  ],
};

function Instruments() {
  const [layout, setLayout] = useState<BoardLayout | undefined>(INSTRUMENTS_LAYOUT);
  const [arrange, setArrange] = useState(false);
  const [tab, setTab] = useState("");
  hooks.instruments = { layout, setArrange };
  const tabs = boardTabs(layout);
  return (
    <Panel
      name="Board"
      head={tabs.length > 0 && <BoardTabs tabs={tabs} value={tab || tabs[0]} onChange={setTab} />}
      tools={<ArrangeKey on={arrange} onClick={() => setArrange((a) => !a)} />}
    >
      <Board
        cards={INSTRUMENTS}
        layout={layout}
        onLayout={setLayout}
        face={face}
        arrange={arrange}
        tab={tab}
        onTab={setTab}
        latest={{ position: 0.4818, speed: 2.08 }}
        add={["section", "label", "hline", "vline"]}
        empty="Add a monitor block on the Flow: its instrument shows here."
      />
    </Panel>
  );
}

// ---- as Julix: removable cards, a drop target, Boards as tabs a drag switches ----

/** What the rows beside the Board drag: a variable or a figure, by id. */
const DRAG_TYPE = "application/x-paperboat-board-card";
const SOURCES: Record<string, Card & { from: string }> = {
  θ: { kind: "plot", detail: "a vector · 2000", resizable: true, from: "Variables" },
  ω: { kind: "plot", detail: "a vector · 2000", resizable: true, from: "Variables", series: 1 },
  energy: { kind: "number", detail: "a number", size: "compact", from: "Variables", series: 2 },
  "Figure 2": {
    kind: "plot",
    detail: "pendulum.jl · run 3",
    size: "large",
    resizable: true,
    from: "Figures",
    series: 2,
  },
};
type Boards = Record<string, { cards: Record<string, Card>; layout: BoardLayout | undefined }>;
const BOARDS: Boards = {
  "Compare damping": {
    cards: {
      "Figure 1": { kind: "plot", detail: "pendulum.jl · run 3", size: "large", resizable: true },
      c: { kind: "number", detail: "a number", size: "compact", series: 1 },
      "θ(t)": { kind: "plot", detail: "Figure 1 · 1 of 2", resizable: true, series: 1 },
    },
    layout: undefined,
  },
  Energy: {
    cards: {
      "energy(t)": { kind: "plot", detail: "Figure 2", resizable: true, series: 2 },
      "Figure 4": { kind: "gone", detail: "pendulum.jl · run 3" },
    },
    layout: undefined,
  },
};

function Figures() {
  const [boards, setBoards] = useState<Boards>(BOARDS);
  const [open, setOpen] = useState("Compare damping");
  const [arrange, setArrange] = useState(false);
  const [landed, setLanded] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // the row being dragged: a drag's data is hidden until the drop, so the page keeps its own note of what it is
  const dragged = useRef<string | undefined>(undefined);
  const { toasts, show, dismiss } = useToasts();
  const board = boards[open];
  const set = (name: string, change: (b: Boards[string]) => Boards[string]) =>
    setBoards((all) => ({ ...all, [name]: change(all[name]) }));
  const land = (id: string) => {
    setLanded(null);
    requestAnimationFrame(() => setLanded(id));
  };
  hooks.figures = {
    boards,
    open,
    setOpen,
    setArrange,
    land,
    removed: hooks.figures?.removed ?? [],
    drops: hooks.figures?.drops ?? [],
    dragTabs: hooks.figures?.dragTabs ?? [],
  };
  const onRemove = (r: Removed<Card>) => {
    hooks.figures.removed.push(r.id);
    const name = open;
    set(name, (b) => {
      const { [r.id]: _gone, ...cards } = b.cards;
      return { cards, layout: r.layout };
    });
    show({
      title: `${r.card.name ?? r.id} removed from ${name}`,
      state: "done",
      actions: [
        {
          label: "Undo",
          run: () => set(name, (b) => ({ cards: { ...b.cards, [r.id]: r.card }, layout: r.before })),
        },
      ],
    });
  };
  const drop = useMemo(
    () => ({
      accepts: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return null;
        const id = dragged.current;
        const c = id ? SOURCES[id] : undefined;
        return c?.size ?? "normal";
      },
      onDrop: (at: { col: number; row: number; tab: string }, e: DragEvent) => {
        const id = e.dataTransfer.getData(DRAG_TYPE);
        const src = SOURCES[id];
        if (!src) return;
        const { from: _from, ...card } = src;
        const name = open;
        hooks.figures.drops.push({ id, board: name, ...at });
        const before = boards[name];
        set(name, (b) => ({ cards: { ...b.cards, [id]: card }, layout: placeCard(b.layout, id, at, at.tab) }));
        setDragging(false);
        show({
          title: `${id} added to ${name}`,
          detail: "live · run 3",
          state: "done",
          actions: [
            {
              label: "Show",
              run: () => {
                setOpen(name);
                land(id);
              },
            },
            { label: "Undo", run: () => set(name, () => before) },
          ],
        });
      },
    }),
    // biome-ignore lint/correctness/useExhaustiveDependencies: set and show are the page's own, stable enough here
    [boards, open],
  );
  const names = Object.keys(boards);
  return (
    <div className="demo-figures">
      <Panel name="Workspace" className="demo-sources">
        <ul className="demo-rows">
          {Object.entries(SOURCES).map(([id, s]) => (
            <li
              key={id}
              draggable
              data-source={id}
              title="Drag to a Board"
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_TYPE, id);
                e.dataTransfer.effectAllowed = "copy";
                dragged.current = id;
                setDragging(true);
              }}
              onDragEnd={() => {
                dragged.current = undefined;
                setDragging(false);
              }}
            >
              <b>{id}</b>
              <small>
                {s.from} · {s.detail}
              </small>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel
        name={open}
        showName={!(dragging || names.length > 1)}
        head={
          (dragging || names.length > 1) && (
            <BoardTabs
              tabs={names.map((n) => ({ value: n, label: n, count: Object.keys(boards[n].cards).length }))}
              value={open}
              onChange={setOpen}
              onDragOver={(t) => {
                hooks.figures.dragTabs.push(t);
                setOpen(t);
              }}
            />
          )
        }
        tools={<ArrangeKey on={arrange} onClick={() => setArrange((a) => !a)} />}
      >
        <Board
          cards={board.cards}
          layout={board.layout}
          onLayout={(l) => set(open, (b) => ({ ...b, layout: l }))}
          face={face}
          tools={(p) => (
            <Key round size="sm" icon="kebab-vertical" label={`More: ${p.block}`} onClick={() => undefined} />
          )}
          arrange={arrange}
          tab=""
          onTab={() => undefined}
          add={[]}
          removable
          touch={q.get("touch") !== "0"}
          onRemove={onRemove}
          drop={drop}
          landed={landed}
          empty="Nothing on the Board yet: drag a variable or a figure's card here."
        />
      </Panel>
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

// ---- the switch: the Board in place of the script, and back ----

function Switch() {
  const [on, setOn] = useState(false);
  hooks.switch = { on, set: setOn };
  return (
    <div className="demo-switch">
      <div className="demo-bar">
        <Key size="sm" icon="a-board" aria-pressed={on} onClick={() => setOn((o) => !o)}>
          Board
        </Key>
      </div>
      <BoardSwitch
        showBoard={on}
        board={
          <Panel name="Compare damping">
            <Board
              cards={BOARDS["Compare damping"].cards}
              layout={undefined}
              onLayout={() => undefined}
              face={face}
              arrange={false}
              tab=""
              onTab={() => undefined}
            />
          </Panel>
        }
      >
        <Panel name="pendulum.jl">
          <pre className="demo-script">
            {"g, L, c = 9.81, 1.0, 0.25\nf(u) = [u[2], -g / L * sin(u[1]) - c * u[2]]\n\nfigure(1); lines(t, θ)"}
          </pre>
        </Panel>
      </BoardSwitch>
    </div>
  );
}

function Empty() {
  return (
    <Panel name="Board">
      <Board
        cards={{}}
        layout={undefined}
        onLayout={() => undefined}
        face={face}
        arrange={false}
        tab=""
        onTab={() => undefined}
        empty="Nothing on the Board yet: drag a variable or a figure's card here."
      />
    </Panel>
  );
}

// ---- Simplicial's controls and dials: set and read during a run ----

const DIALS: Record<string, BoardCard> = {
  target: { size: "normal", order: 0 },
  trim: { size: "compact", order: 0 },
  voltage: { size: "normal", order: 0 },
  speed: { size: "large", order: 0 },
  heading: { size: "large", order: 0 },
};

function Dials() {
  const [layout, setLayout] = useState<BoardLayout | undefined>({
    columns: 6,
    instruments: [
      { block: "target", at: [0, 0] },
      { block: "trim", at: [2, 0] },
      { block: "voltage", at: [3, 0] },
      { block: "speed", at: [0, 1] },
      { block: "heading", at: [2, 1] },
    ],
  });
  const [arrange, setArrange] = useState(false);
  const [running, setRunning] = useState(true);
  const [target, setTarget] = useState(7);
  const [trim, setTrim] = useState(0);
  const speed = target + trim;
  const faces: Record<string, React.ReactElement> = {
    target: (
      <SliderInstrument
        name="target"
        value={running ? target : 7}
        from={0}
        to={10}
        initial={7}
        unit="rad/s"
        live={running}
        onChange={setTarget}
      />
    ),
    trim: (
      <KnobInstrument
        name="trim"
        value={running ? trim : 0}
        from={-2}
        to={2}
        initial={0}
        unit="rad/s"
        live={running}
        onChange={setTrim}
      />
    ),
    voltage: (
      <LevelInstrument name="voltage" from={-12} to={12} latest={(trim + target - 5) * 3} unit="V" idle={!running} />
    ),
    speed: <GaugeInstrument name="speed" latest={speed} from={0} to={12} redFrom={10} unit="rad/s" idle={!running} />,
    heading: <GaugeInstrument name="heading" latest={trim * 90} from={-180} to={180} fullTurn idle={!running} />,
  };
  return (
    <Panel
      name="Board"
      tools={
        <>
          <Key onClick={() => setRunning((r) => !r)}>{running ? "Stop" : "Run"}</Key>
          <ArrangeKey on={arrange} onClick={() => setArrange((a) => !a)} />
        </>
      }
    >
      <Board
        cards={DIALS}
        layout={layout}
        onLayout={setLayout}
        face={(p) => faces[p.block]}
        arrange={arrange}
        tab=""
        onTab={() => undefined}
        empty="Add a control or a dial on the Flow."
      />
    </Panel>
  );
}

// ---- small cards: a figure's and a Scope's names on one line ----

const NAMES = ["pendulum.theta", "arm.alpha", "motor.current", "motor.voltage", "load.torque", "ref.theta"];
const XS = Array.from({ length: 201 }, (_, i) => i / 100);
const TRACES = NAMES.map((label, k) => ({ label, x: XS, y: XS.map((t) => Math.sin(3 * t + k) * (1 - k * 0.1)) }));
const CHANNELS = TRACES.map((s) => ({ id: s.label, label: s.label, unit: "V", buf: { times: s.x, values: s.y } }));
const SMALL: BoardLayout = {
  columns: 6,
  instruments: [
    { block: "Figure S", size: "compact", at: [0, 0] },
    { block: "Scope S", size: "compact", at: [1, 0] },
    { block: "Figure M", size: "normal", at: [2, 0] },
    { block: "Scope M", size: "normal", at: [4, 0] },
  ],
};
const SMALL_CARDS: Record<string, BoardCard> = { "Figure S": {}, "Scope S": {}, "Figure M": {}, "Scope M": {} };

function Small() {
  return (
    <Panel name="Board">
      <Board
        cards={SMALL_CARDS}
        layout={SMALL}
        onLayout={() => undefined}
        face={(p) =>
          p.block.startsWith("Scope") ? (
            <Scope name={p.block} channels={CHANNELS} version={0} live={false} settings={{}} small />
          ) : (
            <figure className="instrument">
              <div className="screen" style={{ display: "flex" }}>
                <Plot2D tile series={TRACES} axes={{ title: { text: "Step" }, ylim: [-1.2, 1.2] }} />
              </div>
              <figcaption>
                <b>{p.block}</b>
              </figcaption>
            </figure>
          )
        }
        arrange={false}
        tab=""
        onTab={() => undefined}
      />
    </Panel>
  );
}

type Hooks = {
  instruments: { layout: BoardLayout | undefined; setArrange: (on: boolean) => void };
  figures: {
    boards: Boards;
    open: string;
    setOpen: (b: string) => void;
    setArrange: (on: boolean) => void;
    land: (id: string) => void;
    removed: string[];
    drops: { id: string; board: string; col: number; row: number; tab: string }[];
    dragTabs: string[];
  };
  switch: { on: boolean; set: (on: boolean) => void };
  ready: boolean;
};
const hooks = {} as Hooks;
(window as unknown as { board: Hooks }).board = hooks;

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const ready = useRef(false);
  useEffect(() => {
    ready.current = true;
    hooks.ready = true;
  }, []);
  return (
    <main className="demo-board">
      <section id="instruments">
        <h2>Instruments</h2>
        <Instruments />
      </section>
      <section id="figures">
        <h2>Figures and variables</h2>
        <Figures />
      </section>
      <section id="switch">
        <h2>The switch</h2>
        <Switch />
      </section>
      <section id="empty">
        <h2>Empty</h2>
        <Empty />
      </section>
      <section id="dials">
        <h2>Controls and dials</h2>
        <Dials />
      </section>
      <section id="small">
        <h2>Small plots</h2>
        <Small />
      </section>
    </main>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
