// The page lanesBrowser.test.ts drives: live Scopes with 2, 4 and 6 units on a Board's S and M cards (board), and one
// full-size Scope of a height (full). What each canvas writes is kept on it until it is drawn anew.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Board } from "../../src/board/Board.tsx";
import { Scope } from "../../src/plot/scope/index.ts";

/** A text a canvas writes: its string, how it is set and where its ink lies, in canvas px. */
export type Written = { text: string; align: string; left: number; right: number; top: number; bottom: number };

declare global {
  interface Window {
    board: () => void;
    full: (height: number, units: number) => void;
  }
  interface HTMLCanvasElement {
    written?: Written[];
  }
}

const { clearRect, fillText } = CanvasRenderingContext2D.prototype;
CanvasRenderingContext2D.prototype.clearRect = function (x, y, w, h) {
  this.canvas.written = [];
  clearRect.call(this, x, y, w, h);
};
CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
  const m = this.measureText(text);
  // under a zoomed page the canvas is scaled: the box as it lands on it
  const { a, d, e, f } = this.getTransform();
  (this.canvas.written ??= []).push({
    text,
    align: this.textAlign,
    left: a * (x - m.actualBoundingBoxLeft) + e,
    right: a * (x + m.actualBoundingBoxRight) + e,
    top: d * (y - m.actualBoundingBoxAscent) + f,
    bottom: d * (y + m.actualBoundingBoxDescent) + f,
  });
  fillText.call(this, text, x, y);
};

const SIGNALS: [string, string, number, number][] = [
  ["pendulum.theta", "rad", 0, 1],
  ["motor.current", "A", 0, 0.8],
  ["motor.voltage", "V", 0, 12],
  ["load.torque", "N m", 0, 0.4],
  ["motor.temp", "°C", 40, 3],
  ["load.speed", "rad/s", 6, 2],
];
const t = Array.from({ length: 201 }, (_, i) => i / 100);
const channels = SIGNALS.map(([label, unit, at, amp], k) => ({
  id: label,
  label,
  unit,
  buf: { times: t, values: t.map((x) => at + amp * Math.sin(3 * x + k)) },
}));

const box = document.getElementById("root")!;
const root = createRoot(box);

// S and M cards in turn, by units
const instruments = [2, 4, 6].flatMap((n, i) => [
  { block: `S${n}`, size: "compact" as const, at: [i, 0] as [number, number] },
  { block: `M${n}`, size: "normal" as const, at: [i * 2, 1] as [number, number] },
]);

window.board = () => {
  box.style.cssText = "width:1200px;height:400px;display:flex;flex-direction:column";
  flushSync(() =>
    root.render(
      <Board
        cards={Object.fromEntries(instruments.map((i) => [i.block, {}]))}
        layout={{ columns: 6, instruments }}
        onLayout={() => undefined}
        face={(p) => (
          <Scope
            name={p.block}
            channels={channels.slice(0, Number(p.block.slice(1)))}
            version={1}
            live
            settings={{}}
            small
          />
        )}
        arrange={false}
        tab=""
        onTab={() => undefined}
      />,
    ),
  );
};

window.full = (height, units) => {
  box.style.cssText = `width:700px;height:${height}px;display:flex;flex-direction:column`;
  flushSync(() =>
    root.render(
      <Scope
        key={`${height} ${units}`}
        name="Scope"
        channels={channels.slice(0, units)}
        version={1}
        live={false}
        settings={{}}
      />,
    ),
  );
};
