// The page namesBrowser.test.ts drives: a figure and a live Scope, six names each, on a Board's S and M cards (board;
// with names longer than a line, long; with a short first name, short), an app's own line with keys in its names on an S
// card (app), a Scope in a box of a width (narrow; with one long name, lone), one sample more in every channel (sample),
// a line as an app writes its own: keys in its names, and names set aside (chips); and where one line of the three kinds
// cuts a name (cuts). Lines measured are counted.
import type { ReactNode } from "react";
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
    long: () => void;
    short: (touch?: boolean) => void;
    app: (width: number, first: string, touch?: boolean) => void;
    lone: (width: number) => void;
    narrow: (width: number) => void;
    sample: (value: number) => void;
    chips: () => void;
    cuts: (kind: Kind, n: number) => Promise<string[]>;
    measured: number;
  }
}

type Kind = "figure" | "scope" | "app";

const NAMES = ["pendulum.theta", "arm.alpha", "motor.current", "motor.voltage", "load.torque", "ref.theta"];
// the first fits beside an S card's keys, alone though not with a Scope's value
const SHORT = ["load.w", "arm.alpha", "motor.current"];
// two that no line of an S card holds; the underscores are typeset as TeX on a figure
const LONG = ["pendulum.joint.angular_velocity_estimate", "arm.alpha", "controller.output_voltage_saturated"];
const x = Array.from({ length: 101 }, (_, i) => i / 50);
const series = NAMES.map((label, k) => ({ label, x, y: x.map((t) => Math.sin(3 * t + k)) }));
const bufs = series.map((s) => ({ times: [...s.x], values: [...s.y] }));
const channels = NAMES.map((label, k) => ({ id: label, label, unit: "rad", buf: bufs[k]! }));
const longSeries = LONG.map((label, k) => ({ ...series[k]!, label }));
const longChannels = LONG.map((label, k) => ({ ...channels[k]!, id: label, label }));
const shortSeries = SHORT.map((label, k) => ({ ...series[k]!, label }));
const shortChannels = SHORT.map((label, k) => ({ ...channels[k]!, id: label, label }));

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

const scope = (name: string, of = channels) => (
  <Scope name={name} channels={of} version={version} live settings={{}} small />
);

const keys = () => (
  <>
    <Key round size="sm" icon="pin" label="Pin" onClick={() => undefined} />
    <Key round size="sm" icon="kebab-vertical" label="More" onClick={() => undefined} />
  </>
);

const board = (curves = series, of = channels, touch?: boolean) => (
  <Board
    touch={touch}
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
        scope(p.block, of)
      ) : (
        <figure className="instrument">
          <div className="screen" style={{ display: "flex" }}>
            <Plot2D tile series={curves} axes={{ title: { text: "Step" }, ylim: [-1.2, 1.2] }} />
          </div>
          <figcaption>
            <b>{p.block}</b>
          </figcaption>
        </figure>
      )
    }
    tools={keys}
    arrange={false}
    tab=""
    onTab={() => undefined}
    removable
  />
);

/** One S card with a line as Articula writes it, a × in every name, drawn over the card's top. */
const app = (first: string, touch?: boolean) => {
  const names = [first, ...NAMES.slice(1, 3)];
  return (
    <Board
      cards={{ appS: {} }}
      layout={{ columns: 6, instruments: [{ block: "appS", size: "compact", at: [0, 0] }] }}
      onLayout={() => undefined}
      face={() => (
        <figure className="instrument">
          <div className="screen" style={{ position: "relative", alignSelf: "stretch", color: "var(--text)" }}>
            <NamesLine names={names}>
              {names.map((name) => (
                <span key={name} className="pb-name">
                  <svg width="12" height="6" aria-hidden />
                  <span className="pb-name-text">{name}</span>
                  <button type="button" className="pb-names-key" aria-label={`Take ${name} out`} style={{ width: 17 }}>
                    ×
                  </button>
                </span>
              ))}
            </NamesLine>
          </div>
        </figure>
      )}
      tools={keys}
      touch={touch}
      arrange={false}
      tab=""
      onTab={() => undefined}
      removable
    />
  );
};

let drawn: () => ReactNode = board;
const draw = () => flushSync(() => root.render(drawn()));

const show = (width: number, what: () => ReactNode) => {
  box.style.cssText = `width:${width}px;height:200px;display:flex;flex-direction:column`;
  drawn = what;
  draw();
};
window.board = () => show(1200, () => board());
window.long = () => show(1200, () => board(longSeries, longChannels));
window.short = (touch) => show(1200, () => board(shortSeries, shortChannels, touch));
window.app = (width, first, touch) => show(width, () => app(first, touch));
window.lone = (width) => show(width, () => scope("lone", longChannels.slice(0, 1)));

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

// Names as long as a person's, in a face whose letters are not whole pixels wide. An app's line is set larger: its names
// are of lengths whose widths round down to whole pixels there, as the curves' do on a figure and a Scope.
const CURVES = ["arm angle", "pendulum angle", "arm speed", "pendulum speed", "motor voltage", "energy"];
const CHIPS = ["torque", "voltage", "motor speed", "motor torque", "encoder", "energy"];
let mounts = 0;

/** One line with `n` names in a box `width` wide, drawn anew so that it is measured as it mounts. */
const one = (kind: Kind, n: number, width: number) => {
  const names = (kind === "app" ? CHIPS : CURVES).slice(0, n);
  const curves = series.slice(0, n).map((s, i) => ({ ...s, label: names[i]! }));
  const key = ++mounts;
  box.style.cssText = `width:${width}px;height:130px;display:flex;flex-direction:column`;
  drawn = () => (
    <div key={key} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {kind === "figure" ? (
        <Plot2D tile series={curves} axes={{ title: { text: "Swing-up" }, ylim: [-1.2, 1.2] }} />
      ) : kind === "scope" ? (
        <Scope name="one" channels={channels.slice(0, n)} version={version} live settings={{}} small />
      ) : (
        <NamesLine names={names}>
          {names.map((name) => (
            <span key={name} className="pb-name">
              <span className="pb-name-text">{name}</span>
              <button type="button" className="pb-names-key" aria-label={`Take ${name} out`}>
                ×
              </button>
            </span>
          ))}
        </NamesLine>
      )}
    </div>
  );
  draw();
};

// laid out, in CSS pixels with their fraction
const wide = (el: Element) => Number.parseFloat(getComputedStyle(el).width);

/** The closed line as it stands: its room, how many names stand, whether one of them is cut, and what `k` would need. */
const stand = () => {
  const el = document.querySelector<HTMLElement>(".pb-names")!;
  const names = [...el.querySelectorAll<HTMLElement>(":scope > .pb-name")];
  const standing = names.filter((p) => !p.hasAttribute("data-waits"));
  const has = standing.map(wide),
    room = wide(el),
    gap = Number.parseFloat(getComputedStyle(el).columnGap);
  el.setAttribute("data-measure", "");
  const whole = names.map(wide),
    more = wide(el.querySelector(".pb-names-more")!);
  el.removeAttribute("data-measure");
  const need = (k: number) => {
    const parts = k < names.length ? [...whole.slice(0, k), more] : whole;
    return parts.reduce((sum, w) => sum + w + gap, -gap);
  };
  return { room, standing: standing.length, cut: has.some((w, i) => whole[i]! - w > 0.01), need };
};

const frame = () => new Promise((r) => requestAnimationFrame(r));

/** Where a closed line of `n` names cuts one that it should not: for every count of names that can stand, at the widths
 *  round the one where its room is just enough for them, drawn anew there and narrowed to there. A name may be cut only
 *  where it stands alone and has no room. */
window.cuts = async (kind, n) => {
  const faults: string[] = [];
  const check = (how: string) => {
    const s = stand();
    if (s.cut && !(s.standing === 1 && s.need(1) > s.room))
      faults.push(`${how}: ${s.standing} cut, ${s.room} px for ${s.need(s.standing).toFixed(3)}`);
  };
  one(kind, n, 1500);
  await document.fonts.ready;
  one(kind, n, 1500);
  if (stand().standing !== n) faults.push(`${stand().standing} of ${n} stand on a wide card`);
  check("wide");
  const needs = Array.from({ length: n }, (_, i) => stand().need(i + 1));
  for (const need of needs) {
    // the box in which the line has just that room
    let under = 100,
      over = 1500;
    for (let i = 0; i < 16; i++) {
      const width = (under + over) / 2;
      one(kind, n, width);
      if (stand().room >= need) over = width;
      else under = width;
    }
    for (const by of [-1, -0.6, -0.3, -0.1, 0, 0.1, 0.3, 0.6, 1]) {
      one(kind, n, over + by);
      check(`anew at ${(over + by).toFixed(2)} px`);
    }
    one(kind, n, over + 0.6);
    box.style.width = `${over - 0.3}px`;
    await frame();
    await frame();
    check(`narrowed to ${(over - 0.3).toFixed(2)} px`);
  }
  return faults;
};
