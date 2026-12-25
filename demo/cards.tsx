// PictureCard in every state, light beside dark: `npm run demo`, then open demo/cards.html. A model's runs as Articula
// shows them (one that goes, a stopped and a failed one, a pinned one; click, Ctrl, Shift or the ticks pick several of
// one model; a second model under a folded head) and a script's figures as Julix does (one shown at a time).
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { PictureCard, PictureCardGroup, useCardPicks, type PictureCardState } from "../src/controls/PictureCard.tsx";
import { useTheme } from "../src/theme/theme.tsx";

type Run = { id: string; n: number; sub?: string; time: string; j: number; state?: PictureCardState };
const DRIVE: Run[] = [
  { id: "d5", n: 5, sub: "J = 0.02", time: "14:33", j: 0.1, state: { is: "running", says: "1.2 of 2 s", onStop() {} } },
  { id: "d4", n: 4, sub: "R = 2", time: "14:31", j: 0.5 },
  {
    id: "d3",
    n: 3,
    sub: "J = 0.3 · d = 0.2 · R = 2",
    time: "14:28",
    j: 1,
    state: { is: "stopped", says: "stopped at 1.2 s" },
  },
  { id: "d2", n: 2, time: "14:26", j: 2, state: { is: "failed", says: "failed at 0.4 s" } },
  { id: "d1", n: 1, sub: "as the model", time: "14:20", j: 0.3 },
];
const RIG: Run[] = [
  { id: "r2", n: 2, sub: "c = 4", time: "13:58", j: 0.4 },
  { id: "r1", n: 1, sub: "as the model", time: "13:52", j: 0.8 },
];

/** A motor's speed after a step, slower with a heavier load `j`; in the run's own colour while several are picked. */
function Speed({ j, color }: { j: number; color: string }) {
  const points = Array.from(
    { length: 25 },
    (_, i) => `${2 + i * 2},${(34 - 29 * (1 - Math.exp(-i / 6 / j))).toFixed(1)}`,
  );
  return (
    <svg viewBox="0 0 54 38" aria-hidden="true">
      <polyline points={points.join(" ")} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function Runs({ first = [] }: { first?: string[] }) {
  const [picked, setPicked] = useState(first);
  const [pinned, setPinned] = useState(["d1"]);
  const [gone, setGone] = useState<string[]>([]);
  const [folded, setFolded] = useState(["Rig"]);
  const press = useCardPicks(picked, setPicked);
  const flip = (all: string[], id: string) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]);
  const group = (name: string, all: Run[]) => {
    const runs = all.filter((r) => !gone.includes(r.id));
    const ids = runs.map((r) => r.id);
    return (
      <PictureCardGroup
        name={name}
        count={`${runs.length} runs`}
        open={!folded.includes(name)}
        onFold={() => setFolded(flip(folded, name))}
        onRemove={() => setGone([...gone, ...ids.filter((id) => !pinned.includes(id))])}
        removeLabel={`Delete the runs of ${name} that aren't pinned`}
      >
        {runs.map((r) => {
          const on = picked.includes(r.id);
          return (
            <PictureCard
              key={r.id}
              picture={<Speed j={r.j} color={on && picked.length > 1 ? `var(--series-${r.n})` : "var(--text-muted)"} />}
              paper
              name={`Run ${r.n}`}
              sub={r.sub}
              time={r.time}
              state={r.state}
              on={on}
              several={picked.length > 1}
              onOpen={(how) => press(ids, r.id, how)}
              onTick={() => press(ids, r.id, "toggle")}
              pinned={pinned.includes(r.id)}
              onPin={() => setPinned(flip(pinned, r.id))}
              onRemove={() => setGone([...gone, r.id])}
              onDragStart={(e) => e.dataTransfer.setData("text/plain", `Run ${r.n}`)}
              title="Show it. Ctrl click compares it with the others; drag it to a Board"
            />
          );
        })}
      </PictureCardGroup>
    );
  };
  return (
    <>
      {group("Drive", DRIVE)}
      {group("Rig", RIG)}
    </>
  );
}

function Figures() {
  const [shown, setShown] = useState(1);
  return (
    <PictureCardGroup name="pendulum.jl" time="14:28" count="3 figures" onRemove={() => {}}>
      {[1, 2, 3].map((n) => (
        <PictureCard
          key={n}
          picture={n === 3 ? "plot" : <Speed j={n / 2} color="var(--text-muted)" />}
          paper={n !== 3}
          name={`Figure ${n}`}
          sub="pendulum.jl · JulixPlot"
          wrap
          on={shown === n}
          onOpen={() => setShown(shown === n ? 0 : n)}
          onRemove={() => {}}
        />
      ))}
    </PictureCardGroup>
  );
}

function Column({ theme }: { theme: "theme-light" | "theme-dark" }) {
  return (
    <div
      className={theme}
      style={{ display: "grid", gap: 14, padding: 14, color: "var(--text)", background: "var(--surface-ground)" }}
    >
      {[
        ["Simulate", "at rest", <Runs key="a" />],
        ["Simulate", "three picked", <Runs key="b" first={["d4", "d3", "d1"]} />],
        ["Workspace", "Julix's figures", <Figures key="c" />],
      ].map(([title, note, body]) => (
        <section key={String(note)} className="panel" aria-label={`${title}, ${note}`} style={{ width: 320 }}>
          <div className="panel-head">
            <b>{title}</b>
            <small>{note}</small>
          </div>
          <div className="panel-body" style={{ paddingBottom: 8 }}>
            {body}
          </div>
        </section>
      ))}
    </div>
  );
}

function Demo() {
  useTheme("light");
  return (
    <div style={{ display: "flex", flexWrap: "wrap", font: "var(--size-sm) / 1.45 var(--font-sans)" }}>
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
