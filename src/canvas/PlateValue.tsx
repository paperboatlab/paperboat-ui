// A value drawn on its plate (plateValue.ts says what fits): a number or a name in the middle, a matrix between its
// brackets, a text in quotes, a switch.
import { BlockIcon } from "./BlockIcon.tsx";
import { CELL } from "./icon.ts";
import { SHAPE, type PlateValue as Shown } from "./plateValue.ts";
import type { IconDef } from "./types.ts";

const INK = "var(--ink, var(--text))";

const toggle = (on: boolean): IconDef => ({
  g: [
    { t: "rect", x: 25, y: 35, w: 50, h: 30, corner: "md" },
    { t: "ellipse", x: on ? 50 : 30, y: 40, w: 20, h: 20, fill: on ? "ink" : "none" },
  ],
});

function Brackets({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const side = (at: number, in_: number) =>
    `${at + in_},${y - h / 2} ${at},${y - h / 2} ${at},${y + h / 2} ${at + in_},${y + h / 2}`;
  return (
    <g fill="none" stroke={INK} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points={side(x - w / 2, 3)} />
      <polyline points={side(x + w / 2, -3)} />
    </g>
  );
}

const mono = { fill: INK, stroke: "none", dominantBaseline: "central", fontFamily: "var(--font-mono)" } as const;

export function PlateValue({ value }: { value: Shown }) {
  if (value.kind === "switch") return <BlockIcon icon={toggle(value.on)} />;
  const { x, y } = value;
  return (
    <svg className="icon-art" width={CELL.w} height={CELL.h} viewBox={`0 0 ${CELL.w} ${CELL.h}`} aria-hidden="true">
      {value.kind === "text" ? (
        value.lines.map((line, i) => (
          <text
            key={i}
            {...mono}
            x={x}
            y={y + (i - (value.lines.length - 1) / 2) * (value.size + 2)}
            textAnchor="middle"
            fontFamily={`var(--font-${value.font})`}
            fontSize={value.size}
          >
            {line}
          </text>
        ))
      ) : value.kind === "shape" ? (
        <>
          <Brackets x={x} y={y} {...SHAPE} />
          <text {...mono} x={x} y={y} textAnchor="middle" fontSize={value.shape.length > 5 ? 11 : 12.5}>
            {value.shape}
          </text>
        </>
      ) : (
        <>
          <Brackets x={x} y={y} w={value.w} h={value.h} />
          {value.cells.map((row, i) =>
            row.map((cell, j) => (
              <text
                key={`${i},${j}`}
                {...mono}
                x={x - value.w / 2 + 4 + value.columns[j]}
                y={y + (i - (value.cells.length - 1) / 2) * (value.size + 1.5)}
                textAnchor="end"
                fontSize={value.size}
              >
                {cell}
              </text>
            )),
          )}
        </>
      )}
    </svg>
  );
}
