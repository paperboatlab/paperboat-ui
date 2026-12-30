// A tile's title and names over its drawing (Plot2D `tile`, a figure on a small card): the title cut where it must,
// whole in its tooltip; the curves' names beside it as one line (NamesLine.tsx), so none lies on the curves at rest.
import { NamesLine } from "../NamesLine.tsx";
import { type Interpreter, TexText } from "../TexText.tsx";
import type { LegendItem } from "./Plot2DLegend.tsx";

export function TileHead({
  title,
  titleTex,
  tip,
  items,
  hidden,
}: {
  /** Empty: the names alone. */
  title: string;
  titleTex: Interpreter;
  /** What the title's tooltip says. */
  tip: string;
  items: readonly LegendItem[];
  hidden: ReadonlySet<string>;
}) {
  return (
    <div className="pb-plot2d-head">
      {title && (
        <div className="pb-plot2d-title" data-tip={tip}>
          <TexText text={title} interpreter={titleTex} />
        </div>
      )}
      {items.length > 0 && (
        <NamesLine names={items.map((i) => i.label)} role="list">
          {items.map((item, idx) => (
            <span key={idx} role="listitem" className={`pb-plot2d-entry pb-name${hidden.has(item.key) ? " off" : ""}`}>
              {item.mark}
              <span className="pb-name-text">
                <TexText text={item.label} interpreter={item.interpreter} />
              </span>
            </span>
          ))}
        </NamesLine>
      )}
    </div>
  );
}
