// A tile's title and legend on one line over its drawing (Plot2D `tile`, a figure on a small card): the title cut
// where it must, whole in its tooltip; the legend at its right where both fit whole. Where they don't, Plot2D keeps
// the legend in the plot, under the pointer: it never lies on the curves at rest.
import { useLayoutEffect, useRef } from "react";
import { type Interpreter, TexText } from "../TexText.tsx";
import { type LegendItem, Plot2DLegend } from "./Plot2DLegend.tsx";

/** The room between the title and the legend, and the title's own padding. */
const BETWEEN = 16;

export function TileHead({
  title,
  titleTex,
  tip,
  items,
  hidden,
  beside,
  onBeside,
}: {
  title: string;
  titleTex: Interpreter;
  /** What the title's tooltip says. */
  tip: string;
  items: readonly LegendItem[];
  hidden: ReadonlySet<string>;
  /** The legend fits on the title's line. */
  beside: boolean;
  onBeside: (fits: boolean) => void;
}) {
  const head = useRef<HTMLDivElement>(null);
  const names = JSON.stringify(items.map((i) => i.label));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `title` and `names` say when to measure again
  useLayoutEffect(() => {
    const el = head.current;
    const text = el?.querySelector<HTMLElement>(".pb-plot2d-title > .pb-tex");
    const legend = el?.querySelector<HTMLElement>(":scope > .pb-plot2d-legend");
    if (!el || !text || !legend) return;
    const measure = () => {
      if (el.clientWidth) onBeside(text.offsetWidth + BETWEEN + legend.offsetWidth <= el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    for (const of of [el, text, legend]) ro.observe(of);
    return () => ro.disconnect();
  }, [title, names, onBeside]);
  return (
    <div className="pb-plot2d-head" ref={head}>
      <div className="pb-plot2d-title" data-tip={tip}>
        <TexText text={title} interpreter={titleTex} />
      </div>
      {items.length > 0 && <Plot2DLegend items={items} hidden={hidden} beside={beside} />}
    </div>
  );
}
