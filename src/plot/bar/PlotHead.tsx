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
import { listKeys } from "./listKeys.ts";
import { onlyOne } from "./onlyOne.ts";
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
  /** A piece of its curve's mark, between the tick and the name, where the colour and dash don't say it all (dots, a
   *  patch); `look` says what it is of. */
  mark?: { look: string; node: ReactNode };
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
  const tip = `${s.hidden ? "Show" : "Hide"} ${s.name}${s.about ? ` (${s.about})` : ""}`;
  // the number is written into its box; where no box of it is in sight, on the plot or here, the tooltip says it
  const box = useCallback(
    (el: HTMLSpanElement | null) => {
      if (!el || !values) return;
      const key = el.closest<HTMLElement>("[data-tip]");
      const off = values.add(s.id, el);
      const quiet =
        key &&
        values.unseen(s.id, (text) => {
          // x–y's x is text, not a key: its tooltip is there for its number alone
          const own = s.fixed ? s.name : tip;
          const says = text ? `${own}\n${text}${s.unit ? ` ${s.unit}` : ""}` : s.fixed ? "" : tip;
          if (key.dataset.tip !== says) key.dataset.tip = says;
        });
      return () => {
        off();
        quiet?.();
      };
    },
    [values, s.id, s.unit, s.fixed, s.name, tip],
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
      <span className={`${cls} pb-plot-fixed`} data-tip="">
        {name}
        {reading}
      </span>
    );
  const props = {
    size: "sm" as const,
    "aria-pressed": !s.hidden,
    "aria-label": s.name,
    "aria-describedby": [reading && described, unitInCaret && unitId].filter(Boolean).join(" ") || undefined,
    "data-tip": tip,
    onClick: () => onPress(s.id),
    children: (
      <>
        <Tick signal={s} />
        {s.mark && (
          <span className="pb-plot-mark" aria-hidden>
            {s.mark.node}
          </span>
        )}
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
  /** The name is a text that is never cut (a figure's title, the script's own): where it doesn't fit whole beside the
   *  keys, it stands on a line of its own over the plot, in the middle. */
  wholeName?: boolean;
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
  s.mark?.look,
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
    props.wholeName,
    props.state,
    props.signals?.map(lookOf),
    !!props.values,
    !!props.onAdd,
    props.addOpen,
    props.compact,
  ]);
  return (
    <div className="pb-plothead" ref={tipsRef} data-whole={props.wholeName || undefined}>
      <Row look={look} latest={latest} />
      {props.children}
    </div>
  );
}

/** The least a lone signal's key is cut to, and the plot's name beside it (px). */
const KEY_LEAST = 56;
const NAME_LEAST = 40;

const Row = memo(
  function Row({ look, latest }: { look: string; latest: RefObject<PlotHeadProps> }) {
    const { name, nameTex, wholeName, state, values, onAdd, addOpen, compact } = latest.current;
    const signals = (latest.current.signals ?? []).map((s) => {
      if (!s.menu) return s;
      const now = () => latest.current.signals?.find((other) => other.id === s.id)?.menu?.items;
      return { ...s, menu: { ...s.menu, items: runNow(s.menu.items, now) } };
    });
    const box = useRef<HTMLDivElement>(null);
    const [shown, setShown] = useState(signals.length);
    const [open, setOpen] = useState<false | "pointer" | "keys">(false);
    const rest = useRef<HTMLElement | null>(null); // the "N more" key, which its list hangs from
    const me = useRef({});
    /** The plot round the row: where the focus goes when the list's key goes away. */
    const plot = () => box.current?.closest<HTMLElement>("[tabindex]");
    const press = (id: string) => latest.current.onSignal?.(id);
    const hidden = Math.max(0, signals.length - shown);
    // How many show is worked out from the widths the row has, once for each change of what it holds, of its room or
    // of a number's width, and never from the answer before: the "N more" key is as wide whatever count it says
    // (plotBar.css), and nothing here runs again because the count changed. Within one such measuring it only falls.
    // biome-ignore lint/correctness/useExhaustiveDependencies: `look` says what the row holds
    useLayoutEffect(() => {
      const el = box.current;
      if (!el) return;
      const head = el.parentElement!;
      const keys = () => [...el.querySelectorAll<HTMLElement>(":scope > .pb-plot-signal")];
      const rest = () => el.querySelector<HTMLElement>(":scope > .pb-plot-rest")!;
      const gap = () => parseFloat(getComputedStyle(el).columnGap) || 0;
      /** Folds the row to a step and says how many signals show at it. */
      const at = (step: string) => {
        head.dataset.fold = step;
        return fitCount(
          keys().map((k) => k.offsetWidth),
          gap(),
          el.clientWidth,
          rest().offsetWidth,
        );
      };
      // the first step at which every signal shows; else the fewest words gone at which one does
      const steps: string[] = compact ? ["add values", "add state values"] : [...HEAD_STEPS];
      let fit = 0; // how many the last pass found room for
      let room = -1; // the row's width before any step: another one starts a new measuring
      /** A whole name that leaves no room for every key, or is wider than the row, gets a line of its own. */
      const place = () => {
        delete head.dataset.name;
        const title = wholeName ? head.querySelector<HTMLElement>(":scope > .pb-plot-name") : null;
        if (!title) return;
        if (at(steps[0]) < signals.length || title.offsetWidth > head.clientWidth) head.dataset.name = "over";
      };
      const measure = () => {
        delete el.dataset.tight;
        el.style.minWidth = "";
        head.dataset.fold = steps[0];
        place();
        const was = room;
        room = el.clientWidth;
        const all = steps.find((step) => at(step) === signals.length);
        const found = at(all ?? steps.find((step) => at(step) > 0) ?? steps[steps.length - 1]);
        fit = room === was ? Math.min(fit, found) : found;
        if (!fit && signals.length) tighten();
        values?.seen("keys", !head.dataset.fold?.includes("values"));
        setShown(fit || Math.min(1, signals.length));
      };
      // Not even one fits: the first shows all the same, and the plot's name gives it room, then its own name is cut.
      const tighten = () => {
        const one = keys()[0].offsetWidth;
        const more = signals.length > 1 ? rest().offsetWidth + gap() : 0;
        // what the row's other parts leave, the name aside, and a few letters of the name
        const others = [...head.children].filter((c) => c !== el && !c.classList.contains("pb-plot-name"));
        const left =
          head.clientWidth -
          others.reduce((sum, c) => sum + (c as HTMLElement).offsetWidth, 0) -
          (head.children.length - 1) * (parseFloat(getComputedStyle(head).columnGap) || 0) -
          (head.dataset.name === "over" ? 0 : NAME_LEAST);
        el.dataset.tight = "";
        el.style.minWidth = `${Math.max(more + Math.min(one, KEY_LEAST), Math.min(more + one, left))}px`;
      };
      measure();
      // a longer number can only push signals out: while as many fit, the row is left as it is
      const widened = values?.onWiden(() => {
        if (!fit || at(head.dataset.fold ?? "") !== fit) measure();
      });
      if (typeof ResizeObserver === "undefined") return widened;
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => {
        ro.disconnect();
        widened?.();
      };
    }, [look]);
    // without the row (a plot that got low), its legend says the numbers
    useLayoutEffect(() => () => values?.seen("keys", true), [values]);
    useLayoutEffect(() => {
      if (hidden || !open) return;
      // the key is gone, every signal in the row
      const held = !!document.activeElement?.closest(".pb-plot-others");
      setOpen(false);
      if (held) plot()?.focus({ preventScroll: true });
    }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps -- as the count changes
    // the row goes with the list open (a plot that got low): the focus to the plot, not lost with its key
    const listed = useLatest(open);
    useLayoutEffect(
      () => () => {
        if (listed.current && document.activeElement?.closest(".pb-plot-others"))
          plot()?.focus({ preventScroll: true });
      },
      [], // eslint-disable-line react-hooks/exhaustive-deps -- as the row goes
    );
    return (
      <>
        {name !== undefined && (
          <b className="pb-plot-name" data-tip={name}>
            {nameTex ? <TexText text={name} interpreter={nameTex} /> : name}
          </b>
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
              if (!open) onlyOne(me.current, () => setOpen(false));
              setOpen(open ? false : e.detail === 0 ? "keys" : "pointer");
            }}
          >
            <span>
              <span className="pb-plot-count" style={{ minWidth: `${String(signals.length).length}ch` }}>
                {hidden || signals.length}
              </span>{" "}
              more
            </span>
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
            {/* biome-ignore lint/a11y/noStaticElementInteractions: ↑↓ Home End among its keys, which take the focus */}
            <div className="pb-plot-list" ref={tipsRef} onKeyDown={listKeys}>
              {signals.slice(shown).map((s) => (
                <SignalKey key={s.id} signal={s} values={values} onPress={press} />
              ))}
            </div>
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
