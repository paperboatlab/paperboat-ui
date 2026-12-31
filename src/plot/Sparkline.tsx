// A sparkline: a small, axis-free trace for a card, a gutter or a glance. The Scope is the
// full instrument; this is the shared minimum every app can draw without pulling uPlot.
import { runs } from "./gaps.ts";

export type SparklineProps = {
  values: readonly number[];
  width?: number;
  height?: number;
  color?: string;
  /** Draw a faint fill under the line. */
  fill?: boolean;
  className?: string;
  label?: string;
};

export function Sparkline({
  values,
  width = 120,
  height = 32,
  color = "var(--signal)",
  fill = false,
  className,
  label,
}: SparklineProps) {
  if (values.length === 0)
    return <svg className={className} width={width} height={height} role="img" aria-label={label ?? "sparkline"} />;
  const there = (i: number) => Number.isFinite(values[i]);
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (!there(i)) continue;
    if (values[i] < lo) lo = values[i];
    if (values[i] > hi) hi = values[i];
  }
  const span = hi - lo || 1;
  const pad = 1;
  const x = (i: number) => pad + (i / Math.max(1, values.length - 1)) * (width - pad * 2);
  // a line of its own for each run between the gaps
  const lines = runs(values.length, there).map(([from, to]) => {
    const points = values
      .slice(from, to)
      .map((v, i) => `${x(from + i).toFixed(2)},${(height - pad - ((v - lo) / span) * (height - pad * 2)).toFixed(2)}`)
      .join(" ");
    // a value alone has no line: named twice, a line of no length, which its round caps draw as a dot
    return { from, to, lone: to - from === 1, points: to - from === 1 ? `${points} ${points}` : points };
  });
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label ?? "sparkline"}
    >
      {fill &&
        lines.map((l) => (
          <polygon
            key={l.from}
            points={`${x(l.from)},${height - pad} ${l.points} ${x(l.to - 1)},${height - pad}`}
            fill={color}
            opacity={0.14}
          />
        ))}
      {lines.map((l) => (
        <polyline
          key={l.from}
          points={l.points}
          fill="none"
          stroke={color}
          strokeWidth={l.lone ? 3 : 1.2}
          strokeLinecap={l.lone ? "round" : undefined}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}
