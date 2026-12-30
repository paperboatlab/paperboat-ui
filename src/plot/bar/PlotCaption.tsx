// A short plot's one row under it (short.ts): its name, its state and the bar. The state's word goes and its dot stays
// where the word would cost the bar a key.
import { type ReactNode, useCallback, useLayoutEffect, useRef } from "react";
import { tipsRef } from "../../menus/tips.ts";
import { type Interpreter, TexText } from "../TexText.tsx";
import { foldAttr, LEVELS } from "./fit.ts";
import { COMPACT_LEVEL, PlotBar, type PlotBarProps } from "./PlotBar.tsx";
import { type PlotState, PlotStateText } from "./PlotHead.tsx";

export function PlotCaption({
  as: Tag = "div",
  name,
  nameTex,
  state,
  bar,
  children,
}: {
  /** "figcaption" inside a figure. */
  as?: "div" | "figcaption";
  name?: string;
  /** How the name is read (a figure's title). */
  nameTex?: Interpreter;
  state?: PlotState;
  bar: PlotBarProps;
  /** After the state: an Edited chip. */
  children?: ReactNode;
}) {
  const box = useRef<HTMLElement | null>(null);
  const tips = useCallback((el: HTMLElement | null) => {
    box.current = el;
    return tipsRef(el);
  }, []);
  // measured when what the row holds changes, and when its room does
  const holds = JSON.stringify([
    name,
    state,
    bar.compact,
    !!bar.freeze,
    !!bar.view,
    bar.span?.label,
    !!bar.trigger,
    !!bar.measure,
  ]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `holds` says when to measure again
  useLayoutEffect(() => {
    const el = box.current;
    const row = el?.querySelector<HTMLElement>(":scope > .pb-plotbar");
    if (!el || !row) return;
    const fits = () => row.scrollWidth <= row.clientWidth + 1;
    const measure = () => {
      const was = row.dataset.fold ?? "";
      // the step the bar takes beside the dot alone: with the word it must hold at the same one
      el.dataset.state = "dot";
      let level = bar.compact ? COMPACT_LEVEL : 0;
      for (; ; level++) {
        row.dataset.fold = foldAttr(level);
        if (level >= LEVELS || fits()) break;
      }
      el.dataset.state = "";
      if (!fits()) el.dataset.state = "dot";
      row.dataset.fold = was;
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [holds]);
  return (
    <Tag className="pb-plot-caption" ref={tips}>
      {name !== undefined && (
        <b className="pb-plot-name" data-tip={name}>
          {nameTex ? <TexText text={name} interpreter={nameTex} /> : name}
        </b>
      )}
      {state && <PlotStateText state={state} />}
      {children}
      <PlotBar {...bar} />
    </Tag>
  );
}
