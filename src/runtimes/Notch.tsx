// The notch (paperboat-ui#119): a control that lives in a .bay's edge and takes no room until it is used. It is the frame
// itself: the frame's surface rising through the bay's edge, the bay's border carried round it (notchModel.ts draws the
// outline and decides what it does). At rest a small stadium with a key visual (`peek`, often a NotchKey), as wide as
// that needs; open, the
// full content (`children`), as wide as it needs within the room the bay leaves it, scrolling inside rather than ever
// running past it. It opens on hover, on focus, on its key (Enter, Space, a click), on its shortcut, or when
// `openOn` changes; opened by hover, a press on what has just appeared under the pointer does nothing (NOTCH_GUARD_MS); it closes `idleMs` after the pointer and focus have left, unless a menu in it is open, or at once on
// Esc when it is the topmost layer (the kit's dismiss layers: the page doesn't hear that Esc) or a press outside. Opening, it rises, then widens; with reduced motion it
// switches. It never covers what `avoid` names, nor the cards' rounded feet: it fits between them, and one that may
// yield steps aside while it is open. Place it inside the bay (anywhere: it finds the bay round it); its layer is
// fixed, so the bay's overflow doesn't clip it and it can cover the bay's border. The content's container (for
// container queries) is its room. It sets --notch-rise on the bay: how far it rises open, for the bay's panels to keep
// clear at their foot. A narrow room drops the content's parts named in `drops`, in turn, till it fits (notchModel.ts
// `notchDrops`). At rest a ▶ (Run) is greyed while the content's primary key is off, and says that key's reason.
//
// The parts a run notch is made of (paperboat-ui#157): the key at rest as data (`NotchPeek`, which `peek` takes as it
// takes a NotchKey), `NotchSep` between groups of keys, `NotchTime` (a mono readout, its unit muted), `NotchChip` (a
// quiet mono text key: a solver, a runtime), `NotchWell` (the thing a run goes to, with its state and key) and
// `useTicker` (a clock that ticks while a run goes). A run that is somebody else's says whose on its progress line: the
// key's `owner`, and `NotchRider` round the open notch's line.
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from "react";
import { ariaShortcut, chordMatches, describe, type Chord } from "../commands/commands.ts";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { dialogOpen } from "../dialogs/modal.ts";
import { PersonDisc } from "../people/PersonDisc.tsx";
import { pageZoom } from "../theme/scale.ts";
import { Icon } from "../icons/Icon.tsx";
import {
  NOTCH_GUARD_MS,
  NOTCH_IDLE_MS,
  NOTCH_SIDE,
  NOTCH_SIZE,
  NOTCH_SPIN_RING,
  NOTCH_STEP_MS,
  notchControl,
  notchDrops,
  notchGeometry,
  notchPath,
  notchTimer,
  type Avoided,
  type NotchEdge,
  type NotchGeometry,
  type NotchOwner,
  type NotchPeek,
  type NotchSize,
  type Shape,
} from "./notchModel.ts";

export type NotchAvoid = string | { selector: string; yieldTo?: boolean };

/** For an app whose own command (a menu item, its registry's key) opens the notch: as its shortcut does. */
export type NotchHandle = { toggle: () => void };

export type NotchProps = {
  /** Its help id: F1 with the focus in it opens its page in the docs (helpModel.ts helpIdAt). */
  help?: string;
  /** The bay's edge it lives in. */
  edge?: NotchEdge;
  /** Its name, for the key at rest and the group open ("Run controls"). */
  label: string;
  /** The key that opens and closes it (Ctrl . by default); null: none of its own (an app's command calls `handle`). */
  shortcut?: Chord | null;
  /** The keys shown for it when they are an app's command's ("Ctrl ."): its key's title and aria-keyshortcuts. */
  keys?: string;
  idleMs?: number;
  /** Controlled: open or not; else it keeps its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** It opens when this changes (not on the first render), then closes as usual: a run's start, say. */
  openOn?: unknown;
  /** What it must not cover, by selector inside the bay. */
  avoid?: NotchAvoid[];
  size?: NotchSize;
  /** The key visual at rest: a NotchPeek (drawn as a NotchKey), or any node. */
  peek: ReactNode | NotchPeek;
  /** The full content, open. */
  children: ReactNode;
  /**
   * What a narrow room drops, the least needed first: as few as let the content fit go, set on `.notch-content` as
   * `data-drop` (the app's CSS hides each: `.notch-content[data-drop~="solver"] .run-solver`). An element marked
   * `data-notch-fit` (a part that shrinks) must show whole too.
   */
  drops?: readonly string[];
  handle?: Ref<NotchHandle>;
};

const CTRL_DOT: Chord = { key: ".", ctrl: true };
const FOCUSABLE =
  "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])";
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const refuse = (e: SyntheticEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

/** A box on the page in CSS px: a browser tab's interface scale is CSS zoom on <html>, which a fixed box's place is multiplied by. */
const css = (r: DOMRect, z = pageZoom()) => ({
  left: r.left / z,
  top: r.top / z,
  width: r.width / z,
  height: r.height / z,
  bottom: r.bottom / z,
});

/** The bay's box on the page, its border and corner, and the boxes of what to avoid in its frame, in CSS px. */
function measure(bay: HTMLElement, avoid: NotchAvoid[]) {
  const rect = css(bay.getBoundingClientRect()),
    cs = getComputedStyle(bay);
  const border = parseFloat(cs.borderBottomWidth) || 0;
  const side = parseFloat(cs.borderBottomLeftRadius) || NOTCH_SIDE;
  const els: HTMLElement[] = [],
    boxes: Avoided[] = [];
  for (const a of avoid) {
    const el = bay.querySelector<HTMLElement>(typeof a === "string" ? a : a.selector);
    if (!el || !el.getClientRects().length) continue;
    const r = css(el.getBoundingClientRect());
    els.push(el);
    boxes.push({
      x: r.left - rect.left,
      y: r.top - rect.top,
      w: r.width,
      h: r.height,
      yieldTo: typeof a !== "string" && !!a.yieldTo,
    });
  }
  return { rect, border, side, boxes, els };
}

/** A NotchPeek, not a node: a plain object (a node is a string, a number, an element, a portal, a list or a promise). */
const isPeek = (p: ReactNode | NotchPeek): p is NotchPeek =>
  typeof p === "object" && p !== null && !("$$typeof" in p) && !(Symbol.iterator in p) && !("then" in p);

export function Notch({
  help,
  edge = "bottom",
  label,
  shortcut = CTRL_DOT,
  keys: shown,
  idleMs = NOTCH_IDLE_MS,
  open: controlled,
  onOpenChange,
  openOn,
  avoid = [],
  size = NOTCH_SIZE,
  peek,
  children,
  drops,
  handle,
}: NotchProps) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const layer = useRef<HTMLDivElement>(null),
    mark = useRef<HTMLSpanElement>(null),
    peekKey = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null),
    visual = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<{ rect: ReturnType<typeof css>; g: NotchGeometry; els: HTMLElement[] } | null>(
    null,
  );
  const [box, setBox] = useState<[number, number] | undefined>();
  const [peekWidth, setPeekWidth] = useState<number>();
  // the shape drawn: rest, open, or the step between (the rest's width at the open height)
  const [shape, setShape] = useState<"rest" | "tall" | "open">("rest");

  const set = useCallback(
    (o: boolean) => {
      if (controlled === undefined) setOwn(o);
      onOpenChange?.(o);
    },
    [controlled, onOpenChange],
  );
  const latest = useRef({ open, set });
  latest.current = { open, set };

  const busy = () => {
    const l = layer.current;
    return (
      !!l &&
      (l.matches(":hover") ||
        l.contains(document.activeElement) ||
        !!content.current?.querySelector('[aria-expanded="true"]'))
    );
  };
  const timer = useRef<ReturnType<typeof notchTimer>>(null);
  const ctl = useRef<ReturnType<typeof notchControl<Element>>>(null);
  if (!ctl.current) {
    timer.current = notchTimer(idleMs, () => latest.current.set(false), busy);
    ctl.current = notchControl<Element>({
      set: (o) => latest.current.set(o),
      isOpen: () => latest.current.open,
      timer: timer.current,
      focus: {
        inside: () => !!layer.current?.contains(document.activeElement),
        // the next frame: once the content is no longer inert. Not when the focus has gone elsewhere meanwhile (a
        // Shift+Tab before a late frame): that would pull it back in. Nor when it is in the content already (a click
        // or a Tab there before the frame): taking it to the first key would lose the keys meant for the one chosen
        toContent: () => {
          const from = document.activeElement;
          requestAnimationFrame(() => {
            const now = document.activeElement;
            if (content.current?.contains(now)) return;
            if (now === from || now === document.body || layer.current?.contains(now))
              content.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
          });
        },
        toKey: () => peekKey.current?.focus(),
        to: (el) => {
          if (!(el instanceof HTMLElement) || !el.isConnected || el === document.body) return false;
          el.focus();
          return document.activeElement === el;
        },
      },
    });
  }
  useEffect(() => () => timer.current?.cancel(), []);
  // when the pointer's arrival opened it, and whether the press that goes on now came too soon after that
  const hovered = useRef(-Infinity),
    early = useRef(false);
  useImperativeHandle(handle, () => ({ toggle: () => ctl.current!.shortcut() }), []);

  // where it sits: the bay's box, what it avoids and its content's box, again when any of them changes
  const avoidKey = JSON.stringify(avoid);
  useLayoutEffect(() => {
    const bay = mark.current?.closest<HTMLElement>(".bay");
    if (!bay) return;
    const again = () => {
      const m = measure(bay, avoid);
      const g = notchGeometry({
        width: m.rect.width,
        height: m.rect.height,
        avoid: m.boxes,
        size,
        edge,
        border: m.border,
        side: m.side,
        content: box,
        peekWidth,
      });
      // how far it rises open, for the bay's panels to keep clear at their foot (a list's end, say: padding-bottom)
      bay.style.setProperty("--notch-rise", `${g.open.h}px`);
      setPlace({ rect: m.rect, els: m.els, g });
    };
    again();
    const ro = new ResizeObserver(again);
    ro.observe(bay);
    addEventListener("resize", again);
    bay.addEventListener("pb:avoid", again); // something it avoids came or went (HubFiles)
    return () => {
      ro.disconnect();
      removeEventListener("resize", again);
      bay.removeEventListener("pb:avoid", again);
      bay.style.removeProperty("--notch-rise");
    };
  }, [avoidKey, size, edge, open, box, peekWidth]); // eslint-disable-line react-hooks/exhaustive-deps
  // the content's own box, wrapped to its room, and the key at rest's own width, again when its words change
  const placed = !!place;
  useLayoutEffect(() => {
    const el = content.current,
      key = visual.current;
    if (!el || !key) return;
    const read = () => {
      setBox((b) => (b && b[0] === el.offsetWidth && b[1] === el.offsetHeight ? b : [el.offsetWidth, el.offsetHeight]));
      setPeekWidth(key.offsetWidth);
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    ro.observe(key);
    return () => ro.disconnect();
  }, [placed]);

  // a narrow room: drop the content's parts in turn till it fits (and every part that shrinks shows whole); after every
  // render, when its room changes, and when its content does (a part an app draws through a portal, a clock's text)
  const fit = useRef(() => {});
  fit.current = () => {
    const el = content.current;
    if (!el) return;
    const set = (d: string[]) => {
      const v = d.join(" ");
      if ((el.dataset.drop ?? "") !== v) el.dataset.drop = v;
    };
    if (!drops?.length) return void delete el.dataset.drop;
    const whole = () =>
      [el, ...el.querySelectorAll<HTMLElement>("[data-notch-fit]")].every((x) => x.scrollWidth <= x.clientWidth + 1);
    // measured against the whole room: the content never shrinks for its centring margin (parts.css, flex: none)
    set(notchDrops(drops, (d) => (set(d), whole())));
  };
  useLayoutEffect(() => fit.current());
  const dropsKey = drops?.join(" ") ?? "";
  useLayoutEffect(() => {
    const el = content.current,
      room = el?.parentElement;
    if (!el || !room || !dropsKey) return;
    const ro = new ResizeObserver(() => fit.current());
    ro.observe(room);
    const mo = new MutationObserver(() => fit.current());
    mo.observe(el, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "hidden"],
    });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [placed, dropsKey]);

  // A resting ▶ says "run" (a replay's ▶ has its time beside it, and stays as it is): while the key that would run, the
  // content's primary one, is off, it is greyed as that key is and says that key's reason, at rest and wherever the open
  // notch says nothing of its own. `off` is the reason, "" for a key that gives none
  const invites = isPeek(peek) && peek.icon === "play" && !peek.unit;
  const [off, setOff] = useState<string>();
  useLayoutEffect(() => {
    const el = content.current;
    if (!el || !invites) return setOff(undefined);
    const read = () => {
      const key = el.querySelector<HTMLButtonElement>(".key.primary");
      setOff(key?.disabled ? key.title : undefined);
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "title"] });
    return () => mo.disconnect();
  }, [placed, invites]);

  // what it avoids steps aside while it is open, when it would be covered
  useEffect(() => {
    if (!place || !open) return;
    const out = place.g.yields.map((i) => place.els[i]).filter(Boolean);
    out.forEach((el) => el.setAttribute("data-notch-yield", ""));
    return () => out.forEach((el) => el.removeAttribute("data-notch-yield"));
  }, [place, open]);

  // every opening arms the idle timer, a close hands focus back; the motion: rise, then widen; narrow, then sink
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (open) ctl.current!.opened();
    else ctl.current!.closed();
    if (reduced()) return setShape(open ? "open" : "rest");
    setShape("tall");
    const id = setTimeout(() => setShape(open ? "open" : "rest"), NOTCH_STEP_MS);
    return () => clearTimeout(id);
  }, [open]);

  // open, it is one of the kit's dismissable layers: Esc closes the topmost one only (a dialog over it, a menu in it,
  // else it), and the page doesn't hear that Esc (a run's Esc stops the run only once it is closed); a press outside
  // closes it too
  useDismiss(layer, (why) => (why === "escape" ? ctl.current!.escape() : latest.current.set(false)), { enabled: open });

  // its own shortcut (an app with a command registry gives none and calls `handle`): a Ctrl chord isn't text, so it
  // works in a field too, as the registry's do
  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (!chordMatches(shortcut, e) || e.repeat || dialogOpen()) return;
      e.preventDefault();
      ctl.current!.shortcut();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [shortcut]);

  // a change of openOn opens it for a while
  const seen = useRef(openOn);
  useEffect(() => {
    if (Object.is(seen.current, openOn)) return; // not on mount (twice under StrictMode)
    seen.current = openOn;
    if (!latest.current.open) latest.current.set(true);
    timer.current?.arm();
  }, [openOn]);

  const g = place?.g,
    drawn: Shape | undefined = g && g[shape],
    r = place?.rect;
  const style: CSSProperties =
    r && g
      ? { left: r.left, width: r.width, height: g.height, top: edge === "bottom" ? r.bottom - g.height : r.top }
      : { display: "none" };
  // a box in the layer, from the bay's inner edge (the layer's last px is the bay's border)
  const at = (x: number, w: number, h: number): CSSProperties => ({ left: x, width: w, height: h, [edge]: 1 });
  const keys = shortcut ? describe(shortcut) : shown && describe(shown);
  return (
    <span ref={mark} className="notch-mark">
      <div
        ref={layer}
        className="notch"
        data-help={help}
        data-edge={edge}
        data-open={open || undefined}
        style={style}
        onPointerEnter={() => {
          if (!latest.current.open) {
            hovered.current = Date.now();
            set(true);
          }
          timer.current?.arm();
        }}
        onPointerDownCapture={(e) => {
          early.current =
            Date.now() - hovered.current < NOTCH_GUARD_MS && !!content.current?.contains(e.target as Node);
          if (early.current) {
            refuse(e); // nor does it take the focus
            timer.current?.arm();
          }
        }}
        onPointerUpCapture={(e) => early.current && refuse(e)}
        // detail 0: a click from the keyboard, which is never too soon
        onClickCapture={(e) => early.current && e.detail > 0 && refuse(e)}
        onDoubleClickCapture={(e) => early.current && refuse(e)}
        onPointerLeave={() => timer.current?.arm()}
        onFocus={(e) => {
          if (!layer.current?.contains(e.relatedTarget as Node))
            ctl.current!.focusIn(e.relatedTarget, (e.target as Element) === peekKey.current);
        }}
        onBlur={(e) => {
          if (!layer.current?.contains(e.relatedTarget as Node)) {
            ctl.current!.focusOut();
            timer.current?.arm();
          }
        }}
      >
        {g && drawn && (
          <svg aria-hidden="true">
            <path
              className="notch-fill"
              style={{ d: `path("${notchPath(g.height, drawn, size.fillet, true)}")` } as CSSProperties}
            />
            <path
              className="notch-edge"
              style={{ d: `path("${notchPath(g.height, drawn, size.fillet, false)}")` } as CSSProperties}
            />
          </svg>
        )}
        {g && (
          <>
            <button
              ref={peekKey}
              type="button"
              className="notch-peek"
              style={at(g.rest.x, g.rest.w, g.rest.h)}
              tabIndex={open ? -1 : 0}
              aria-expanded={open}
              aria-keyshortcuts={(shortcut ?? shown) ? ariaShortcut(shortcut ?? shown!) : undefined}
              aria-label={label}
              aria-description={off || undefined}
              title={off || (keys ? `${label} (${keys})` : label)}
              data-off={off !== undefined || undefined}
              onClick={() => ctl.current!.key()}
            >
              <span ref={visual} className="notch-peek-visual">
                {isPeek(peek) ? <NotchKey {...peek} /> : peek}
              </span>
            </button>
            <div
              className="notch-full"
              role="group"
              aria-label={label}
              style={at(g.room.x, g.room.w, g.open.h)}
              inert={!open}
            >
              <div
                ref={content}
                className="notch-content"
                title={off || undefined}
                style={{ marginLeft: g.open.x - g.room.x }}
              >
                {children}
              </div>
            </div>
          </>
        )}
      </div>
    </span>
  );
}

const p = (v: number) => `${Math.round(Math.min(1, Math.max(0, v)) * 1000) / 10}%`;

/**
 * The key visual at rest: the state as a glyph (or a ring that fills, with `ring`; that turns, with `spin`), a grabber
 * that fills with `progress`, and its words (the time: `text` and a muted `unit`, or `children`). `tone` danger: a fault.
 * `owner`: somebody else's run, their disc first.
 */
export function NotchKey({
  icon,
  ring,
  spin,
  progress,
  tone = "accent",
  text,
  unit,
  owner,
  children,
}: NotchPeek & { children?: ReactNode }) {
  const turn = ring ?? (spin ? NOTCH_SPIN_RING : undefined);
  const words = children ?? text;
  return (
    <span className={`notch-key${tone === "danger" ? " danger" : ""}${spin ? " spin" : ""}`}>
      {owner && <PersonDisc small {...owner} />}
      {turn !== undefined ? (
        <span className="notch-ring" style={{ "--notch-p": p(turn) } as CSSProperties} />
      ) : (
        icon && <Icon name={icon} />
      )}
      {progress !== undefined && progress !== null && (
        <span className="notch-grab">
          <i style={{ width: p(progress) }} />
        </span>
      )}
      {(words !== undefined || unit) && (
        <span className="notch-text">
          {words}
          {unit && <i> {unit}</i>}
        </span>
      )}
    </span>
  );
}

/**
 * The open notch's progress line, saying whose run it is: round the app's line, `owner`'s disc rides it at `at` (0 to 1).
 * The line stays as the app draws it, in its accent. Without `owner` this draws nothing of its own, so a line stays the
 * same element either way.
 */
export function NotchRider({ owner, at, children }: { owner?: NotchOwner | null; at: number; children: ReactNode }) {
  return (
    <span className={cls("pb-notch-rider", !!owner && "owned")}>
      {children}
      {owner && (
        <span className="pb-notch-head" style={{ left: p(at) }}>
          <PersonDisc small {...owner} />
        </span>
      )}
    </span>
  );
}

const cls = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

/** A hairline between groups of keys in the open notch (the kit's `.sep`). */
export function NotchSep({ className }: { className?: string }) {
  return <i className={cls("sep", className)} aria-hidden="true" />;
}

/**
 * A time or a place in the open notch, in mono with tabular figures: `value` and its muted `unit` ("2.4", "/ 10 s"), then
 * `children` (any `<i>` in them muted too: "· fit.jl").
 */
export function NotchTime({
  value,
  unit,
  className,
  title,
  children,
}: {
  value?: ReactNode;
  unit?: ReactNode;
  className?: string;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <span className={cls("notch-time", className)} title={title}>
      {value}
      {unit !== undefined && unit !== "" && (
        <>
          {" "}
          <i>{unit}</i>
        </>
      )}
      {children}
    </span>
  );
}

/** A quiet text key in mono in the open notch: what a run runs with (a solver, a runtime), opening where it is set. */
export function NotchChip({ className, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cls("notch-chip", className)} {...rest} />;
}

/** How the thing in a NotchWell stands: `ready` here and idle, `away` not there, `busy` something goes to it or runs on
 *  it (its dot beats), `holds` it keeps what was left on it. */
export type NotchWellState = "ready" | "away" | "busy" | "holds";

/**
 * A thing a run goes to (a board, a server), in one well of the open notch: its drawing and short name, how it stands
 * with a dot, its key (`children`, a Key size="sm"), and a line at its foot that grows while something goes to it.
 * `onOpen`: the name is a key, to where the thing is chosen. An app's `drops` may hide `.pb-notch-well-name`.
 */
export function NotchWell({
  art,
  name,
  title,
  onOpen,
  expanded,
  state,
  says,
  progress,
  className,
  children,
}: {
  /** The thing's drawing, the app's own, 16 px tall. */
  art?: ReactNode;
  name: string;
  /** What the name says on hover: the thing's whole name, where it is, what pressing does. */
  title?: string;
  onOpen?: () => void;
  /** With `onOpen`, where the name opens something over the notch (a Popover): whether that is open. The notch stays
   *  open while it is. */
  expanded?: boolean;
  state: NotchWellState;
  /** How it stands, in a few words or a NotchTime. */
  says: ReactNode;
  /** 0 to 1; absent: no line. */
  progress?: number;
  className?: string;
  children?: ReactNode;
}) {
  const thing = (
    <>
      {art}
      <b className="pb-notch-well-name">{name}</b>
    </>
  );
  return (
    <span className={cls("pb-notch-well", `is-${state}`, className)}>
      {onOpen ? (
        <button type="button" className="pb-notch-well-thing" title={title} aria-expanded={expanded} onClick={onOpen}>
          {thing}
        </button>
      ) : (
        <span className="pb-notch-well-thing" title={title}>
          {thing}
        </span>
      )}
      <span className="pb-notch-well-says">
        <i className="pb-notch-well-dot" aria-hidden="true" />
        {says}
      </span>
      {children}
      {progress !== undefined && (
        <span className="pb-notch-well-line" aria-hidden="true">
          <i style={{ width: p(progress) }} />
        </span>
      )}
    </span>
  );
}

/**
 * A run's failure in the open notch, in mono in the danger's text colour, cut short with its whole on hover (`title`).
 * It keeps 16 characters (or all of a shorter one) while the notch's other drops go, and gives way only at the last,
 * `tight` (paperboat-ui#225: Julix's and Simplicial's own rule). With `onClick` it is a key (Julix's: to the line that
 * failed); without, words.
 */
export function NotchError({ className, type = "button", onClick, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  if (!onClick) {
    const { title, children, id, "aria-label": label } = rest;
    return (
      <span className={cls("notch-error", className)} title={title} id={id} aria-label={label}>
        {children}
      </span>
    );
  }
  return <button type={type} className={cls("notch-error", className)} onClick={onClick} {...rest} />;
}

/**
 * The time now (Date.now()), drawn again every `ms` while `on` (a run's clock, so it moves without the page redrawing);
 * off, the time of each render. Put it in the smallest part that shows the time (the key at rest), so the rest isn't
 * drawn again.
 */
export function useTicker(on: boolean, ms = 100): number {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(tick, ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return Date.now();
}
