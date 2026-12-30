// The bar under a plot, only buttons: Freeze, the view (Time | X–Y | Frequency), the time shown, the trigger while one
// is on; then Move | Zoom, Fit, Measure and More. A box is a button, a coloured box is on, joined boxes are one of
// these, a small arrow opens a list. The plot says what it has and what is on; this draws it, folds it as its room runs
// out (measured, fit.ts) and names it. Every part can be left out. It renders again only when that changes, never at a
// sample.
import { memo, useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { describe } from "../../commands/keys.ts";
import { Segmented } from "../../controls/controls.tsx";
import { Key } from "../../controls/Key.tsx";
import { useLatest } from "../../hooks/useLatest.ts";
import { Icon } from "../../icons/Icon.tsx";
import { MenuKey, type MenuEntry } from "../../menus/Menu.tsx";
import { tipsRef } from "../../menus/tips.ts";
import { foldAttr, LEVELS } from "./fit.ts";
import { runNow } from "./runNow.ts";

/** What a drag on the plot does. */
export type PlotTool = "move" | "zoom";

export type PlotBarProps = {
  /** Hold the picture while the run goes on. */
  freeze?: { on: boolean; disabled?: boolean; onToggle: () => void };
  view?: { value: string; options: readonly PlotView[]; onChange: (view: string) => void };
  /** The time shown ("Last 10 s", "Whole run") and its choices: a menu of `items`, or with `onOpen` what the plot
   *  hangs from the key itself (the items and more, such as a field for any number of seconds). */
  span?: { label: string; items: MenuEntry[]; open?: boolean; onOpen?: (key: HTMLElement, keyboard: boolean) => void };
  /** The trigger, while one is on: its edge, and what opens its settings. */
  trigger?: { edge: string; open: boolean; onOpen: (key: HTMLElement, keyboard: boolean) => void };
  /** What a drag does: Move | Zoom. */
  tool?: PlotTool;
  onTool?: (tool: PlotTool) => void;
  /** Whether the plot's wheel takes Ctrl (a plot in a page that scrolls): Move's hint says so. */
  wheel?: "always" | "ctrl";
  onFit?: () => void;
  fitDisabled?: boolean;
  /** The plot shows less than everything: Fit says so. */
  away?: boolean;
  measure?: { on: boolean; disabled?: boolean; onToggle: () => void };
  /** More. Without it nothing moves out of the bar: its words go and no more. */
  more?: { open: boolean; onOpen: (key: HTMLElement, keyboard: boolean) => void };
  /** A readout in the bar's free room (a figure's point under the pointer): the plot draws into the element given. */
  readoutRef?: (el: HTMLElement | null) => void;
  /** A small tile: the words are gone and the view and the time shown are in More, whatever the room. */
  compact?: boolean;
  /** The step the bar took (fit.ts): More holds what the bar no longer does. */
  onFold?: (level: number) => void;
};

export type PlotView = { value: string; label: string; hint?: string };

/** The step a small tile starts at. */
export const COMPACT_LEVEL = 3;

/** Move | Zoom, in the bar and, when it is folded, in More. */
export function ToolChoice({
  tool,
  onTool,
  wheel,
}: {
  tool: PlotTool;
  onTool: (tool: PlotTool) => void;
  wheel?: "always" | "ctrl";
}) {
  return (
    <Segmented
      size="sm"
      label="Drag to"
      value={tool}
      onChange={onTool}
      options={[
        {
          value: "move",
          label: (
            <>
              <Icon name="move" />
              <span className="pb-w1">Move</span>
            </>
          ),
          tip: `Move: drag the plot along; ${wheel === "ctrl" ? `${describe("Ctrl")} and the wheel zoom` : "the wheel zooms"}`,
        },
        {
          value: "zoom",
          label: (
            <>
              <Icon name="zoom-in" />
              <span className="pb-w1">Zoom</span>
            </>
          ),
          tip: `Zoom: drag a box to zoom into it, as a ${describe("Ctrl")} drag does`,
          tipKeys: "Z",
        },
      ]}
    />
  );
}

export function FreezeKey({ on, disabled, onToggle }: NonNullable<PlotBarProps["freeze"]>) {
  return (
    <Key
      size="sm"
      icon="debug-pause"
      aria-pressed={on}
      disabled={disabled}
      data-tip="Freeze: hold the picture, the run goes on"
      data-tip-keys="F"
      onClick={onToggle}
    >
      <span className="pb-w2">Freeze</span>
    </Key>
  );
}

export function FitKey({ onFit, disabled, away }: { onFit: () => void; disabled?: boolean; away?: boolean }) {
  return (
    <Key
      size="sm"
      icon="screen-full"
      className={away ? "pb-plot-away-from-home" : ""}
      disabled={disabled}
      data-tip="Fit: show all the data (or double-click)"
      data-tip-keys="A"
      onClick={onFit}
    >
      <span className="pb-w1">Fit</span>
    </Key>
  );
}

export function MeasureKey({ on, disabled, onToggle }: NonNullable<PlotBarProps["measure"]>) {
  return (
    <Key
      size="sm"
      icon="measure"
      aria-pressed={on}
      disabled={disabled}
      data-tip="Measure: two cursors and the difference between them"
      data-tip-keys="C"
      onClick={onToggle}
    >
      <span className="pb-w2">Measure</span>
    </Key>
  );
}

export function PlotBar(props: PlotBarProps) {
  const latest = useLatest(props);
  const { freeze, view, span, trigger, measure, more } = props;
  // what the bar draws: it renders again only when this changes
  const look = JSON.stringify([
    freeze && [freeze.on, freeze.disabled],
    view && [view.value, view.options],
    span && [
      span.label,
      span.open,
      !!span.onOpen,
      span.items.map((i) => (typeof i === "object" && "id" in i ? [i.id, i.checked] : i)),
    ],
    trigger && [trigger.edge, trigger.open],
    props.onTool && props.tool,
    props.wheel,
    !!props.onFit,
    props.fitDisabled,
    props.away,
    measure && [measure.on, measure.disabled],
    more && [more.open],
    props.compact,
    !!props.readoutRef,
  ]);
  return <Bar look={look} latest={latest} />;
}

const Bar = memo(
  function Bar({ latest }: { look: string; latest: RefObject<PlotBarProps> }) {
    const {
      freeze,
      view,
      span,
      trigger,
      tool,
      onTool,
      wheel,
      onFit,
      fitDisabled,
      away,
      measure,
      more,
      readoutRef,
      compact,
    } = latest.current;
    const bar = useRef<HTMLDivElement | null>(null);
    const level = useRef(-1);
    // after each render of the bar and each change of its room: the first step at which it holds
    useLayoutEffect(() => {
      const el = bar.current;
      if (!el) return;
      const fold = () => {
        let n = compact ? COMPACT_LEVEL : 0;
        for (; ; n++) {
          el.dataset.fold = foldAttr(n);
          // from the third step on things move into More
          if (n >= (latest.current.more ? LEVELS : 2) || el.scrollWidth <= el.clientWidth + 1) break;
        }
        if (n === level.current) return;
        level.current = n;
        latest.current.onFold?.(n);
      };
      fold();
      if (typeof ResizeObserver === "undefined") return;
      const ro = new ResizeObserver(fold);
      ro.observe(el);
      return () => ro.disconnect();
    });
    const tips = useCallback((el: HTMLDivElement | null) => {
      bar.current = el;
      return tipsRef(el);
    }, []);
    return (
      <div className="pb-plotbar" role="group" aria-label="Plot controls" ref={tips}>
        {freeze && (
          <span className="pb-fold-freeze">
            <FreezeKey {...freeze} onToggle={() => latest.current.freeze?.onToggle()} />
          </span>
        )}
        {view && (
          <span className="pb-fold-view">
            <Segmented
              size="sm"
              label="View"
              value={view.value}
              onChange={(v) => latest.current.view?.onChange(v)}
              options={view.options.map((o) => ({ value: o.value, label: o.label, hint: o.hint }))}
            />
          </span>
        )}
        {span && (
          <span className="pb-fold-view">
            {span.onOpen ? (
              <Key
                size="sm"
                className="pb-plot-span"
                aria-haspopup="dialog"
                aria-expanded={!!span.open}
                data-tip="Time shown"
                onClick={(e) => latest.current.span?.onOpen?.(e.currentTarget, e.detail === 0)}
              >
                {span.label}
                <Icon name="chevron-down" className="pb-plot-caret" />
              </Key>
            ) : (
              <MenuKey
                size="sm"
                menu="Time shown"
                items={runNow(span.items, () => latest.current.span?.items)}
                data-tip="Time shown"
              >
                {span.label}
                <Icon name="chevron-down" className="pb-plot-caret" />
              </MenuKey>
            )}
          </span>
        )}
        {trigger && (
          <span className="pb-fold-trigger">
            <Key
              size="sm"
              className="pb-plot-trigger"
              aria-pressed
              aria-haspopup="dialog"
              aria-expanded={trigger.open}
              data-tip={`Trigger: ${trigger.edge}`}
              data-tip-keys="T"
              onClick={(e) => latest.current.trigger?.onOpen(e.currentTarget, e.detail === 0)}
            >
              <span>
                Trigger<span className="pb-w2">: {trigger.edge}</span>
              </span>
              <Icon name="chevron-down" className="pb-plot-caret" />
            </Key>
          </span>
        )}
        <span className={`pb-plot-gap${readoutRef ? " pb-plot-reads" : ""}`} ref={readoutRef} />
        {tool && onTool && (
          <span className="pb-fold-tools">
            <ToolChoice tool={tool} wheel={wheel} onTool={(t) => latest.current.onTool?.(t)} />
          </span>
        )}
        {onFit && (
          <span className="pb-fold-fit">
            <FitKey onFit={() => latest.current.onFit?.()} disabled={fitDisabled} away={away} />
          </span>
        )}
        {measure && (
          <span className="pb-fold-tools">
            <MeasureKey {...measure} onToggle={() => latest.current.measure?.onToggle()} />
          </span>
        )}
        {more && (
          <Key
            size="sm"
            className="pb-plot-morekey"
            aria-haspopup="dialog"
            aria-expanded={more.open}
            onClick={(e) => latest.current.more?.onOpen(e.currentTarget, e.detail === 0)}
          >
            More
            <Icon name="chevron-down" className="pb-plot-caret" />
          </Key>
        )}
      </div>
    );
  },
  (a, b) => a.look === b.look,
);
