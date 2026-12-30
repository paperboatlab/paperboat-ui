// The row above a plot: its name, its state, a key for each signal (a tick box in the curve's colour, the name, the
// value now; pressed while the curve shows) and Add signal. One row: the signals that don't fit wait behind "N more".
// The plot says what it has and what is on; this draws it, folds it and names it. It renders again only when that
// changes: a sample rewrites the numbers alone (values.ts). A short plot (short.ts) has its signals as a line of text
// instead (PlotLegendLine).
import {
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  useId,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { Key } from "../../controls/Key.tsx";
import { Popover } from "../../dialogs/Popover.tsx";
import { useLatest } from "../../hooks/useLatest.ts";
import { Icon } from "../../icons/Icon.tsx";
import type { MenuEntry } from "../../menus/Menu.tsx";
import { SplitKey } from "../../menus/SplitKey.tsx";
import { tipsRef } from "../../menus/tips.ts";
import { type Interpreter, TexText } from "../TexText.tsx";
import { fitCount, HEAD_STEPS } from "./fit.ts";
import { runNow } from "./runNow.ts";
import type { PlotValues } from "./values.ts";

export type PlotSignal = {
  id: string;
  name: string;
  /** How the name is read, for a figure's maths (TexText); none: as written. */
  tex?: Interpreter;
  /** Its curve's colour, and dash (none: solid). */
  color: string;
  dash?: readonly number[];
  hidden?: boolean;
  unit?: string;
  /** More about it, after its name in the tooltip (its id, "held between samples"). */
  about?: string;
  /** Its unit's other choices, behind a caret on its key. */
  menu?: { name: string; items: MenuEntry[] };
  /** It can't be hidden (x–y's x): text, not a key. */
  fixed?: boolean;
};

/** What a live plot is doing, or that it is a result. */
export type PlotState = "live" | "armed" | "triggered" | "frozen" | "result" | "idle";

const STATES: Record<PlotState, string> = {
  live: "Live",
  armed: "Armed",
  triggered: "Triggered",
  frozen: "Frozen",
  result: "Result",
  idle: "Idle",
};

const lineOf = (dash?: readonly number[]) => (!dash?.length ? "solid" : dash[0] < 3 ? "dot" : "dash");

/** What the plot is doing, in words, with its dot. The tooltip says it where only the dot has room. */
export function PlotStateText({ state }: { state: PlotState }) {
  return (
    <span className="pb-plot-state" data-state={state} data-tip={STATES[state]}>
      {STATES[state]}
    </span>
  );
}

/** A curve's mark: its colour and dash, ticked while it shows. */
function Tick({ signal: s }: { signal: PlotSignal }) {
  return (
    <span
      className="pb-plot-tick"
      data-line={lineOf(s.dash)}
      style={{ "--pb-sig": s.color } as CSSProperties}
      aria-hidden
    >
      <Icon name="chosen" />
    </span>
  );
}

const nameOf = (s: PlotSignal) => (s.tex ? <TexText text={s.name} interpreter={s.tex} /> : s.name);

/** A signal's key: pressed while its curve shows. `away`: it doesn't fit (measured, never seen). */
export function SignalKey({
  signal: s,
  values,
  away,
  onPress,
}: {
  signal: PlotSignal;
  /** Its value now is written after its name. */
  values?: PlotValues;
  away?: boolean;
  onPress: (id: string) => void;
}) {
  const described = useId();
  const unitId = useId();
  const box = useCallback(
    (el: HTMLSpanElement | null) => (el && values ? values.add(s.id, el) : undefined),
    [values, s.id],
  );
  const cls = `pb-plot-signal${away ? " pb-plot-away" : ""}`;
  // a unit with other choices stands in the part that opens them, with the arrow
  const unitInCaret = !!s.menu && !!s.unit && !s.fixed;
  const unit = s.unit && !unitInCaret ? <span className="pb-plot-unit">{s.unit}</span> : null;
  const reading = (values || unit) && (
    <span className="pb-plot-reading" id={described}>
      {values && <span ref={box} className="pb-plot-value" />}
      {unit}
    </span>
  );
  const name = nameOf(s);
  if (s.fixed)
    return (
      <span className={`${cls} pb-plot-fixed`}>
        {name}
        {reading}
      </span>
    );
  const props = {
    size: "sm" as const,
    "aria-pressed": !s.hidden,
    "aria-label": s.name,
    "aria-describedby": [reading && described, unitInCaret && unitId].filter(Boolean).join(" ") || undefined,
    "data-tip": `${s.hidden ? "Show" : "Hide"} ${s.name}${s.about ? ` (${s.about})` : ""}`,
    onClick: () => onPress(s.id),
    children: (
      <>
        <Tick signal={s} />
        <span className="pb-plot-signame">{name}</span>
        {reading}
      </>
    ),
  };
  return s.menu ? (
    <SplitKey
      {...props}
      menu={s.menu.name}
      items={s.menu.items}
      caretLabel={s.menu.name}
      caret={
        unitInCaret ? (
          <span className="pb-plot-unit" id={unitId}>
            {s.unit}
          </span>
        ) : undefined
      }
      className={cls}
    />
  ) : (
    <Key {...props} className={cls} />
  );
}

/** A short plot's legend: the signals as text on one line, each after a piece of its curve's line, dashed where the
 *  curve is. Nothing about them looks like a key. */
export function PlotLegendLine({ signals }: { signals: readonly PlotSignal[] }) {
  return (
    <div className="pb-plot-legend" role="list">
      {signals.map((s) => (
        <span key={s.id} role="listitem" className={`pb-plot-entry${s.hidden ? " off" : ""}`}>
          <svg width="16" height="6" aria-hidden>
            <line
              x1="0"
              y1="3"
              x2="16"
              y2="3"
              style={{ stroke: s.color }}
              strokeWidth="1.6"
              strokeDasharray={s.dash?.join(" ") || undefined}
            />
          </svg>
          {nameOf(s)}
          {s.unit && <i>{s.unit}</i>}
        </span>
      ))}
    </div>
  );
}

export type PlotHeadProps = {
  name?: string;
  /** How the name is read (a figure's title). */
  nameTex?: Interpreter;
  state?: PlotState;
  signals?: readonly PlotSignal[];
  /** The numbers beside the names. */
  values?: PlotValues;
  /** A signal's key pressed: hide it, or show it again. */
  onSignal?: (id: string) => void;
  /** Add signal, and what it opens hangs from `key`; without it there is no such key. */
  onAdd?: (key: HTMLElement) => void;
  addOpen?: boolean;
  /** Little room (a small tile): no numbers, and Add signal shows only its "+". */
  compact?: boolean;
  /** After Add signal: a Compare key, an Edited chip. */
  children?: ReactNode;
};

/** What the row draws of a signal: it renders again when this changes. */
const lookOf = (s: PlotSignal) => [
  s.id,
  s.name,
  s.tex,
  s.color,
  s.dash,
  s.hidden,
  s.unit,
  s.about,
  s.fixed,
  s.menu?.items.map((i) => (typeof i === "object" && "id" in i ? [i.id, i.label, i.checked, i.disabled] : i)),
];

export function PlotHead(props: PlotHeadProps) {
  const latest = useLatest(props);
  const look = JSON.stringify([
    props.name,
    props.nameTex,
    props.state,
    props.signals?.map(lookOf),
    !!props.values,
    !!props.onAdd,
    props.addOpen,
    props.compact,
  ]);
  return (
    <div className="pb-plothead" ref={tipsRef}>
      <Row look={look} latest={latest} />
      {props.children}
    </div>
  );
}

const Row = memo(
  function Row({ latest }: { look: string; latest: RefObject<PlotHeadProps> }) {
    const { name, nameTex, state, values, onAdd, addOpen, compact } = latest.current;
    const signals = (latest.current.signals ?? []).map((s) => {
      if (!s.menu) return s;
      const now = () => latest.current.signals?.find((other) => other.id === s.id)?.menu?.items;
      return { ...s, menu: { ...s.menu, items: runNow(s.menu.items, now) } };
    });
    const box = useRef<HTMLDivElement>(null);
    const [shown, setShown] = useState(signals.length);
    const [open, setOpen] = useState<false | "pointer" | "keys">(false);
    const rest = useRef<HTMLElement | null>(null); // the "N more" key, which its list hangs from
    const press = (id: string) => latest.current.onSignal?.(id);
    const hidden = Math.max(0, signals.length - shown);
    // measured after each render of the row and each change of its room or of a number's width
    useLayoutEffect(() => {
      const el = box.current;
      if (!el) return;
      const head = el.parentElement!;
      const count = () => {
        const keys = [...el.querySelectorAll<HTMLElement>(":scope > .pb-plot-signal")];
        const more = el.querySelector<HTMLElement>(":scope > .pb-plot-rest");
        const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
        return fitCount(
          keys.map((k) => k.offsetWidth),
          gap,
          el.clientWidth,
          more?.offsetWidth ?? 0,
        );
      };
      /** Folds the row to a step and says how many signals show at it. */
      const at = (step: string) => {
        head.dataset.fold = step;
        return count();
      };
      let fit = 0; // how many show
      const measure = () => {
        // the first step at which every signal shows; else the fewest words gone at which one does
        const steps: string[] = compact ? ["add values", "add state values"] : [...HEAD_STEPS];
        const all = steps.find((step) => at(step) === signals.length);
        fit = all !== undefined ? at(all) : at(steps.find((step) => at(step) > 0) ?? steps[steps.length - 1]);
        setShown(fit);
      };
      measure();
      // a longer number can only push signals out: while as many fit, the row is left as it is
      const widened = values?.onWiden(() => {
        if (count() !== fit) measure();
      });
      if (typeof ResizeObserver === "undefined") return widened;
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => {
        ro.disconnect();
        widened?.();
      };
    });
    useLayoutEffect(() => {
      if (!hidden) setOpen(false);
    }, [hidden]);
    return (
      <>
        {name !== undefined && (
          <b className="pb-plot-name">{nameTex ? <TexText text={name} interpreter={nameTex} /> : name}</b>
        )}
        {state && <PlotStateText state={state} />}
        <div className="pb-plot-signals" ref={box}>
          {signals.map((s, k) => (
            <SignalKey key={s.id} signal={s} values={values} away={k >= shown} onPress={press} />
          ))}
          <Key
            size="sm"
            className={`pb-plot-rest${hidden ? "" : " pb-plot-away"}`}
            aria-haspopup="dialog"
            aria-expanded={!!open}
            data-tip="The other signals"
            onClick={(e) => {
              rest.current = e.currentTarget;
              setOpen(open ? false : e.detail === 0 ? "keys" : "pointer");
            }}
          >
            {hidden || signals.length} more
            <Icon name="chevron-down" className="pb-plot-caret" />
          </Key>
        </div>
        {open && (
          <Popover
            anchor={rest}
            label="More signals"
            role="dialog"
            align="end"
            className="pb-plot-others"
            autoFocus={open === "keys"}
            onClose={() => setOpen(false)}
          >
            {signals.slice(shown).map((s) => (
              <SignalKey key={s.id} signal={s} values={values} onPress={press} />
            ))}
          </Popover>
        )}
        {onAdd && (
          <Key
            size="sm"
            icon="add"
            className="pb-plot-add"
            aria-haspopup="dialog"
            aria-expanded={!!addOpen}
            data-tip="Add a signal to this plot"
            onClick={(e) => latest.current.onAdd?.(e.currentTarget)}
          >
            <span>Add signal</span>
          </Key>
        )}
      </>
    );
  },
  (a, b) => a.look === b.look,
);
