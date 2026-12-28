// The page pictureCardBrowser.test.ts drives in Chromium: a panel of runs as Articula makes them (`?panel=runs`: two
// models, one folded; a run that goes, a stopped one, a failed one, a pinned one; several can be picked), one of
// figures as Julix does (`?panel=figures`: one shown at a time, no tick, pin or time), and pictures of several shapes
// (`?panel=shapes`). `?theme=dark`. window.state is what the app holds, window.said what the keys and drags asked for.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { PictureCard, PictureCardGroup, useCardPicks, useTheme, type PictureCardState } from "../src/index.ts";

const q = new URLSearchParams(location.search);
const w = window as unknown as { state: { picked: string[]; pinned: string[]; folded: boolean }; said: string[] };
w.said = [];
const say = (what: string) => w.said.push(what);

type Run = { id: string; n: number; sub?: string; time: string; state?: PictureCardState };
const RUNS: Run[] = [
  {
    id: "d5",
    n: 5,
    sub: "J = 0.3",
    time: "14:33",
    state: { is: "running", says: "1.2 of 2 s", onStop: () => say("stop d5") },
  },
  { id: "d4", n: 4, sub: "R = 2", time: "14:31" },
  {
    id: "d3",
    n: 3,
    sub: "J = 0.3 · d = 0.2 · R = 2 · L = 0.05 · k = 1.4 · Vs = 24",
    time: "14:28",
    state: { is: "stopped", says: "stopped at 1.2 s" },
  },
  { id: "d2", n: 2, time: "14:26", state: { is: "failed", says: "failed at 0.4 s" } },
  { id: "d1", n: 1, sub: "as the model", time: "14:20" },
];
const RIG: Run[] = [
  { id: "r2", n: 2, sub: "as the model", time: "13:58" },
  { id: "r1", n: 1, sub: "c = 4", time: "13:52" },
];
const curve = (
  <svg viewBox="0 0 54 38" aria-hidden="true">
    <polyline points="2,34 6,34 12,12 20,6 52,5" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

function Runs() {
  const [picked, setPicked] = useState<string[]>([]);
  const [pinned, setPinned] = useState(["d1"]);
  const [folded, setFolded] = useState(false);
  const press = useCardPicks(picked, setPicked);
  w.state = { picked, pinned, folded };
  const card = (r: Run, group: string[]) => (
    <PictureCard
      key={r.id}
      picture={curve}
      paper
      name={`Run ${r.n}`}
      sub={r.sub}
      time={r.time}
      state={r.state}
      on={picked.includes(r.id)}
      several={picked.length > 1}
      onOpen={(how) => press(group, r.id, how)}
      onTick={() => press(group, r.id, "toggle")}
      pinned={pinned.includes(r.id)}
      onPin={
        r.id === "r1"
          ? undefined
          : () => setPinned((all) => (all.includes(r.id) ? all.filter((x) => x !== r.id) : [...all, r.id]))
      }
      onRemove={() => say(`remove ${r.id}`)}
      onDragStart={() => say(`drag ${r.id}`)}
    />
  );
  const ids = (runs: Run[]) => runs.map((r) => r.id);
  return (
    <>
      <PictureCardGroup
        name="Drive"
        count="5 runs"
        open={!folded}
        onFold={() => setFolded(!folded)}
        onRemove={() => say("remove Drive")}
        removeLabel="Delete the runs of Drive"
      >
        {RUNS.map((r) => card(r, ids(RUNS)))}
      </PictureCardGroup>
      <PictureCardGroup name="Rig" count="2 runs" onFold={() => {}}>
        {RIG.map((r) => card(r, ids(RIG)))}
      </PictureCardGroup>
    </>
  );
}

function Figures() {
  const [shown, setShown] = useState("");
  w.state = { picked: shown ? [shown] : [], pinned: [], folded: false };
  return (
    <PictureCardGroup name="pendulum.jl" time="14:28" count="2 figures" onRemove={() => say("remove run")}>
      {["1", "2"].map((n) => (
        <PictureCard
          key={n}
          picture={n === "2" ? "plot" : curve}
          paper={n === "1"}
          name={`Figure ${n}`}
          sub={n === "1" ? "pendulum.jl · JulixPlot" : "a-script-with-a-very-long-name-indeed.jl · JulixPlot"}
          wrap
          on={shown === n}
          onOpen={() => setShown(shown === n ? "" : n)}
          onRemove={() => say(`remove ${n}`)}
          labels={{ remove: `Delete Figure ${n} of pendulum.jl` }}
        />
      ))}
    </PictureCardGroup>
  );
}

// a picture of the app's own: `?panel=shapes`, one card for each shape a plot can be saved in
const SHAPES: [string, number, number][] = [
  ["wide", 216, 100],
  ["square", 216, 216],
  ["tall", 216, 378],
];
const flat = (width: number, height: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="gray"/></svg>`,
  )}`;

function Shapes() {
  return SHAPES.map(([name, width, height]) => (
    <PictureCard
      key={name}
      picture={<img src={flat(width, height)} alt="" draggable={false} />}
      paper
      name={name}
      onOpen={() => {}}
    />
  ));
}

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  return (
    <div
      style={{
        width: 300,
        background: "var(--surface-panel)",
        color: "var(--text)",
        font: "var(--size-sm) / 1.45 var(--font-sans)",
        paddingBottom: 12,
      }}
    >
      {q.get("panel") === "shapes" ? <Shapes /> : q.get("panel") === "figures" ? <Figures /> : <Runs />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
