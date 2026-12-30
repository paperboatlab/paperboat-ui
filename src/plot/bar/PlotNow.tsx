// The numbers on a plot's screen, at its top right, where the row above has no room for them beside the names: one
// line, each number with its unit in its curve's colour. Where the line has no room either it is out of sight, and each
// signal's key says its number in its tooltip (values.ts). The row says when the line shows (plotBar.css).
import { useLayoutEffect, useRef } from "react";
import type { PlotSignal } from "./PlotHead.tsx";
import type { PlotValues } from "./values.ts";

export function PlotNow({ signals, values }: { signals: readonly PlotSignal[]; values: PlotValues }) {
  const line = useRef<HTMLDivElement>(null);
  const shown = signals.filter((s) => !s.hidden);
  const look = JSON.stringify(shown.map((s) => [s.id, s.unit]));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `look` says what the line holds
  useLayoutEffect(() => {
    const el = line.current;
    if (!el) return;
    const measure = () => {
      const parts = [...el.children] as HTMLElement[];
      const gaps = (parseFloat(getComputedStyle(el).columnGap) || 0) * Math.max(0, parts.length - 1);
      const fits = parts.reduce((sum, p) => sum + p.offsetWidth, gaps) <= el.clientWidth + 0.5;
      el.toggleAttribute("data-away", !fits);
      values.seen("screen", fits);
    };
    measure();
    const widened = values.onWiden(measure);
    const ro = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      widened();
      values.seen("screen", false);
    };
  }, [values, look]);
  return (
    // the keys say each number to a screen reader
    <div ref={line} className="pb-plot-now" aria-hidden>
      {shown.map((s) => (
        <span key={s.id} style={{ color: s.color }}>
          <span className="pb-plot-value" ref={(el) => (el ? values.add(s.id, el) : undefined)} />
          {s.unit}
        </span>
      ))}
    </div>
  );
}
