// The page namesBrowser.test.ts drives: a figure and a live Scope, six names each, on a Board's S and M cards (board), a
// Scope in a box of a width (narrow), one sample more in every channel (sample), and a line as an app writes its own:
// keys in its names, and names set aside (chips). Lines measured are counted.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Board } from "../../src/board/Board.tsx";
import { Key } from "../../src/controls/Key.tsx";
import { NamesLine } from "../../src/plot/NamesLine.tsx";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { Scope } from "../../src/plot/scope/index.ts";

declare global {
  interface Window {
    board: () => void;
    narrow: (width: number) => void;
    sample: (value: number) => void;
    chips: () => void;
    measured: number;
  }
}

const NAMES = ["pendulum.theta", "arm.alpha", "motor.current", "motor.voltage", "load.torque", "ref.theta"];
const x = Array.from({ length: 101 }, (_, i) => i / 50);
const series = NAMES.map((label, k) => ({ label, x, y: x.map((t) => Math.sin(3 * t + k)) }));
const bufs = series.map((s) => ({ times: [...s.x], values: [...s.y] }));
const channels = NAMES.map((label, k) => ({ id: label, label, unit: "rad", buf: bufs[k]! }));

// NamesLine.tsx marks a line so while it takes its parts' widths
window.measured = 0;
const set = Element.prototype.setAttribute;
Element.prototype.setAttribute = function (name: string, value: string) {
  if (name === "data-measure") window.measured++;
  set.call(this, name, value);
};

const box = document.getElementById("root")!;
const root = createRoot(box);
let version = 1;

const scope = (name: string) => <Scope name={name} channels={channels} version={version} live settings={{}} small />;

const board = () => (
  <Board
    cards={{ figureS: {}, figureM: {}, scopeS: {}, scopeM: {} }}
    layout={{
      columns: 6,
      instruments: [
        { block: "figureS", size: "compact", at: [0, 0] },
        { block: "scopeS", size: "compact", at: [1, 0] },
        { block: "figureM", size: "normal", at: [2, 0] },
        { block: "scopeM", size: "normal", at: [4, 0] },
      ],
    }}
    onLayout={() => undefined}
    face={(p) =>
      p.block.startsWith("scope") ? (
        scope(p.block)
      ) : (
        <figure className="instrument">
          <div className="screen" style={{ display: "flex" }}>
            <Plot2D tile series={series} axes={{ title: { text: "Step" }, ylim: [-1.2, 1.2] }} />
          </div>
          <figcaption>
            <b>{p.block}</b>
          </figcaption>
        </figure>
      )
    }
    tools={() => (
      <>
        <Key round size="sm" icon="pin" label="Pin" onClick={() => undefined} />
        <Key round size="sm" icon="kebab-vertical" label="More" onClick={() => undefined} />
      </>
    )}
    arrange={false}
    tab=""
    onTab={() => undefined}
    removable
  />
);

let drawn = board;
const draw = () => flushSync(() => root.render(drawn()));

window.board = () => {
  box.style.cssText = "width:1200px;height:200px;display:flex;flex-direction:column";
  drawn = board;
  draw();
};

window.narrow = (width) => {
  box.style.cssText = `width:${width}px;height:130px;display:flex;flex-direction:column`;
  drawn = () => scope("narrow");
  draw();
};

// the second of three stands: the others are set aside, whatever the room
window.chips = () => {
  box.style.cssText = "width:600px;height:130px;display:flex;flex-direction:column";
  drawn = () => (
    <NamesLine names={NAMES.slice(0, 3)}>
      {NAMES.slice(0, 3).map((name, i) => (
        <span key={name} className={`pb-name${i === 1 ? "" : " pb-name-aside"}`}>
          <span className="pb-name-text">{name}</span>
          <button type="button" className="pb-names-key" aria-label={`Take ${name} out`}>
            ×
          </button>
        </span>
      ))}
    </NamesLine>
  );
  draw();
};

window.sample = (value) => {
  for (const b of bufs) {
    b.times.push(b.times.at(-1)! + 0.02);
    b.values.push(value);
  }
  version++;
  draw();
};
