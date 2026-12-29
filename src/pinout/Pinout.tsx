// A board as its file draws it, with its pins and what each prints: names at pins, each wired to its pins, or a
// connection point at each pin, where wires end. The shapes, places and printed words are the file's; the colours and
// letters are the page's. Where the names stand is pinoutModel.ts.
import type { ReactNode } from "react";
import {
  layout,
  type PinoutName,
  type PinoutPicture,
  type PinoutShape,
  type PinoutSide,
  sideOf,
  wires,
} from "./pinoutModel.ts";

const anchor = { top: "middle", bottom: "middle", left: "end", right: "start" } as const;

function Shape({ shape }: { shape: PinoutShape }) {
  const className = `pb-look-${shape.look}`;
  if ("path" in shape) return <path className={className} d={shape.path} />;
  if ("rect" in shape) {
    const [x, y, width, height] = shape.rect;
    return <rect className={className} x={x} y={y} width={width} height={height} rx={shape.round} />;
  }
  return (
    <text className={className} x={shape.at[0]} y={shape.at[1]} textAnchor={shape.align}>
      {shape.text}
    </text>
  );
}

/** A pin's pad and what the board prints there, written inward of it. */
function Pad({ place: [x, y], side, printed }: { place: [number, number]; side: PinoutSide; printed: string }) {
  return (
    <>
      <rect x={x - 3.5} y={y - 3.5} width={7} height={7} rx={1.5} />
      {side === "top" || side === "bottom" ? (
        <text
          transform={`translate(${x + 3.6} ${side === "top" ? y + 10.5 : y - 10.5}) rotate(-90)`}
          textAnchor={side === "top" ? "end" : "start"}
        >
          {printed}
        </text>
      ) : (
        <text x={side === "left" ? x + 10.5 : x - 10.5} y={y + 3.6} textAnchor={side === "left" ? "start" : "end"}>
          {printed}
        </text>
      )}
    </>
  );
}

export function Pinout({
  picture,
  label,
  lit,
  names,
  picked = [],
  onPick,
  point,
}: {
  /** The board as it is drawn. */
  picture: PinoutPicture;
  /** The board's name, which starts what a screen reader hears. */
  label: string;
  /** Its power light is lit. */
  lit?: boolean;
  /** Names at pins: each stands outside the board, wired to its pins, and the box grows to hold them. */
  names?: readonly PinoutName[];
  /** The ids whose names are marked. */
  picked?: readonly string[];
  /** A name, or a pin that has one, pressed; absent: they aren't buttons. */
  onPick?: (id: string) => void;
  /** What stands at the middle of each pin's pad, such as a port; `nth` counts the places of one pin (GND) from 0.
   * With it the drawing is its own size, one unit a px (`pinoutSize`), and otherwise the size the page gives it. */
  point?: (pin: string, side: PinoutSide, nth: number) => ReactNode;
}) {
  const uses = new Map((names ?? []).map((n) => [n.pin, n]));
  const { box, names: placed } = layout(picture, names);
  const marked = (id: string) => (picked.includes(id) ? " picked" : "");
  const drawing = (
    // biome-ignore lint/a11y/useSemanticElements: an SVG drawing with buttons in it, not a <fieldset>
    <svg
      className={onPick ? "pb-pinout pickable" : "pb-pinout"}
      viewBox={box.join(" ")}
      width={point && box[2]}
      height={point && box[3]}
      role="group"
      aria-label={[label, ...(names ?? []).map((n) => `Pin ${n.pin}: ${n.name}`)].join(". ")}
    >
      {picture.shapes.map((shape, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the file's list, which never changes its order
        <Shape key={i} shape={shape} />
      ))}
      {picture.light && (
        <circle
          className={lit ? "pb-pinout-led lit" : "pb-pinout-led"}
          cx={picture.light[0]}
          cy={picture.light[1]}
          r={3.5}
        />
      )}
      {picture.pins.map(({ pin, text = pin, at }) => {
        const used = uses.get(pin);
        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: the name over the pin is this button for the keyboard
          <g
            key={`${pin} ${at.join(" ")}`}
            className={used ? `pb-pinout-pin used${marked(used.id)}` : "pb-pinout-pin"}
            onClick={() => used && onPick?.(used.id)}
          >
            <Pad place={at} side={sideOf(at, picture.size)} printed={text} />
          </g>
        );
      })}
      {placed.map((name) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: a button when it can be pressed: SVG has no <button>
        <g
          key={`${name.id} ${name.side}`}
          className={`pb-pinout-name${marked(name.id)}`}
          role={onPick && "button"}
          // a name cut short is said whole, to a screen reader and in the tooltip
          aria-label={name.shown === name.text ? undefined : name.text}
          tabIndex={onPick && 0}
          onClick={() => onPick?.(name.id)}
          onKeyDown={(e) => {
            if (!onPick || (e.key !== "Enter" && e.key !== " ")) return;
            e.preventDefault();
            onPick(name.id);
          }}
        >
          {name.shown !== name.text && <title>{name.text}</title>}
          {wires(name, picture.size).map((d) => (
            <path key={d} d={d} />
          ))}
          {name.turned ? (
            // reading upwards: from the board over it, up to the board under it
            <text
              transform={`translate(${name.x + 4} ${name.y}) rotate(-90)`}
              textAnchor={name.side === "top" ? "start" : "end"}
            >
              {name.shown}
            </text>
          ) : (
            <text
              x={name.x}
              y={name.side === "left" || name.side === "right" ? name.y + 4 : name.y}
              textAnchor={anchor[name.side]}
            >
              {name.shown}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
  if (!point) return drawing;
  const seen = new Map<string, number>();
  return (
    <div className="pb-pinout-points" style={{ width: box[2], height: box[3] }}>
      {drawing}
      {picture.pins.map(({ pin, at }) => {
        const nth = seen.get(pin) ?? 0;
        seen.set(pin, nth + 1);
        return (
          <div key={`${pin} ${nth}`} className="pb-pinout-point" style={{ left: at[0] - box[0], top: at[1] - box[1] }}>
            {point(pin, sideOf(at, picture.size), nth)}
          </div>
        );
      })}
    </div>
  );
}
