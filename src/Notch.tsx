// The notch (paperboat-ui#119): a control that lives in a .bay's edge and takes no room until it is used. It is the frame
// itself: the frame's surface rising through the bay's edge, the bay's border carried round it (notch.ts draws the
// outline). At rest a small stadium with a key visual (`peek`, often a NotchKey); open, the full content (`children`).
// It opens on hover, on focus, on its shortcut, or when `openOn` changes; it closes `idleMs` after the pointer and focus
// have left, unless a menu in it is open, or at once on Esc. Opening, it rises, then widens; with reduced motion it
// switches. It never covers what `avoid` names: it fits between them, and one that may yield steps aside while open.
// Place it inside the bay (anywhere: it finds the bay round it); its layer is fixed, so the bay's overflow doesn't clip
// it and it can cover the bay's border.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { chordMatches, describe, typing, type Chord } from "./commands.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { NOTCH_IDLE_MS, NOTCH_SIZE, NOTCH_STEP_MS, notchGeometry, notchPath, notchTimer, type Avoided, type NotchEdge, type NotchGeometry, type NotchSize, type Shape } from "./notch.ts";

export type NotchAvoid = string | { selector: string; yieldTo?: boolean };

export type NotchProps = {
  /** The bay's edge it lives in. */
  edge?: NotchEdge;
  /** Its name, for the key at rest and the group open ("Run controls"). */
  label: string;
  /** The key that opens and closes it (Ctrl . by default); null: none. */
  shortcut?: Chord | null;
  idleMs?: number;
  /** Controlled: open or not; else it keeps its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** It opens when this changes (not on the first render), then closes as usual: a run's start, say. */
  openOn?: unknown;
  /** What it must not cover, by selector inside the bay. */
  avoid?: NotchAvoid[];
  size?: NotchSize;
  /** The key visual at rest. */
  peek: ReactNode;
  /** The full content, open. */
  children: ReactNode;
};

const CTRL_DOT: Chord = { key: ".", ctrl: true };
const FOCUSABLE = "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])";
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The bay round `el`, its box on the page, and the boxes of what to avoid in its frame. */
function measure(bay: HTMLElement, avoid: NotchAvoid[]): { rect: DOMRect; border: number; boxes: Avoided[]; els: (HTMLElement | null)[] } {
  const rect = bay.getBoundingClientRect();
  const border = parseFloat(getComputedStyle(bay).borderBottomWidth) || 0;
  const els = avoid.map((a) => bay.querySelector<HTMLElement>(typeof a === "string" ? a : a.selector));
  const boxes = els.flatMap((el, i): Avoided[] => {
    if (!el || !el.getClientRects().length) return [];
    const r = el.getBoundingClientRect(), a = avoid[i];
    return [{ x: r.left - rect.left, y: r.top - rect.top, w: r.width, h: r.height, yieldTo: typeof a !== "string" && !!a.yieldTo }];
  });
  return { rect, border, boxes, els: els.filter((el) => el && el.getClientRects().length) };
}

export function Notch({ edge = "bottom", label, shortcut = CTRL_DOT, idleMs = NOTCH_IDLE_MS, open: controlled, onOpenChange, openOn, avoid = [], size = NOTCH_SIZE, peek, children }: NotchProps) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const layer = useRef<HTMLDivElement>(null), mark = useRef<HTMLSpanElement>(null), peekKey = useRef<HTMLButtonElement>(null), full = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ rect: DOMRect; g: NotchGeometry; els: (HTMLElement | null)[] } | null>(null);
  // the shape drawn: rest, open, or the step between (the rest's width at the open height)
  const [shape, setShape] = useState<"rest" | "tall" | "open">("rest");

  const set = useCallback((o: boolean) => {
    if (controlled === undefined) setOwn(o);
    onOpenChange?.(o);
  }, [controlled, onOpenChange]);
  const latest = useRef({ open, set });
  latest.current = { open, set };

  const busy = () => {
    const l = layer.current;
    return !!l && (l.matches(":hover") || l.contains(document.activeElement) || !!full.current?.querySelector('[aria-expanded="true"]'));
  };
  const timer = useRef<ReturnType<typeof notchTimer>>(null);
  if (!timer.current) timer.current = notchTimer(idleMs, () => latest.current.set(false), busy);
  useEffect(() => () => timer.current?.cancel(), []);

  // where it sits: the bay's box and what it avoids, again when the bay or the window changes
  const avoidKey = JSON.stringify(avoid);
  useLayoutEffect(() => {
    const bay = mark.current?.closest<HTMLElement>(".bay");
    if (!bay) return;
    const again = () => {
      const m = measure(bay, avoid);
      setPlace({ rect: m.rect, els: m.els, g: notchGeometry(m.rect.width, m.rect.height, m.boxes, size, edge, m.border) });
    };
    again();
    const ro = new ResizeObserver(again);
    ro.observe(bay);
    addEventListener("resize", again);
    return () => { ro.disconnect(); removeEventListener("resize", again); };
  }, [avoidKey, size, edge, open]); // eslint-disable-line react-hooks/exhaustive-deps

  // what it avoids steps aside while it is open, when it would be covered
  useEffect(() => {
    if (!place || !open) return;
    const out = place.g.yields.map((i) => place.els[i]).filter((el): el is HTMLElement => !!el);
    out.forEach((el) => el.setAttribute("data-notch-yield", ""));
    return () => out.forEach((el) => el.removeAttribute("data-notch-yield"));
  }, [place, open]);

  // the motion: rise, then widen; narrow, then sink
  useEffect(() => {
    if (reduced()) return setShape(open ? "open" : "rest");
    setShape("tall");
    const id = setTimeout(() => setShape(open ? "open" : "rest"), NOTCH_STEP_MS);
    return () => clearTimeout(id);
  }, [open]);

  // the shortcut, and Esc while it is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { open: o, set: s } = latest.current;
      if (shortcut && chordMatches(shortcut, e) && !e.repeat) {
        e.preventDefault();
        if (o) return s(false);
        s(true);
        timer.current?.arm();
        requestAnimationFrame(() => full.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus());
      } else if (e.key === "Escape" && o && (layer.current?.contains(document.activeElement) || !typing(e.target))) {
        if (full.current?.querySelector('[aria-expanded="true"]')) return;  // a menu in it closes first
        s(false);
        if (layer.current?.contains(document.activeElement)) { quiet.current = true; peekKey.current?.focus(); }
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [shortcut]);

  // a change of openOn opens it for a while
  const seen = useRef(openOn);
  useEffect(() => {
    if (Object.is(seen.current, openOn)) return;  // not on mount (twice under StrictMode)
    seen.current = openOn;
    latest.current.set(true);
    timer.current?.arm();
  }, [openOn]);

  // focus given back to the key at rest (Esc) doesn't open it again
  const quiet = useRef(false);
  // every opening starts the wait; it waits again while the pointer or focus is in it (a pointerleave can be missed
  // when the shape changes under a still pointer)
  const enter = () => { if (!latest.current.open) set(true); timer.current?.arm(); };
  const focusIn = () => (quiet.current ? undefined : enter());
  const leave = () => timer.current?.arm();

  const g = place?.g;
  const drawn: Shape | undefined = g && g[shape];
  const r = place?.rect;
  const style: CSSProperties = r && g
    ? { left: r.left, width: r.width, height: g.height, ...(edge === "bottom" ? { top: r.bottom - g.height } : { top: r.top }) }
    : { display: "none" };
  // a shape's box in the layer: from the bay's inner edge (the layer's last px is the bay's border)
  const at = (s: Shape): CSSProperties => ({ left: s.x, width: s.w, height: s.h, [edge]: 1 });
  const keys = shortcut ? describe(shortcut) : undefined;
  return (
    <span ref={mark} className="notch-mark">
      <div ref={layer} className="notch" data-edge={edge} data-open={open || undefined} style={style}
        onPointerEnter={enter} onPointerLeave={leave}
        onFocus={focusIn} onBlur={(e) => { quiet.current = false; if (!layer.current?.contains(e.relatedTarget as Node)) leave(); }}>
        {g && drawn && (
          <svg aria-hidden="true">
            <path className="notch-fill" style={{ d: `path("${notchPath(g.height, drawn, size.fillet, true)}")` } as CSSProperties} />
            <path className="notch-edge" style={{ d: `path("${notchPath(g.height, drawn, size.fillet, false)}")` } as CSSProperties} />
          </svg>
        )}
        {g && (
          <>
            <button ref={peekKey} type="button" className="notch-peek" style={at(g.rest)} tabIndex={open ? -1 : 0}
              aria-expanded={open} aria-keyshortcuts={keys?.replace("Ctrl", "Control")} aria-label={label} title={keys ? `${label} (${keys})` : label}
              onFocus={() => { if (!quiet.current) requestAnimationFrame(() => full.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()); }}>
              {peek}
            </button>
            <div ref={full} className="notch-full" role="group" aria-label={label} style={at(g.open)} inert={!open}>
              {children}
            </div>
          </>
        )}
      </div>
    </span>
  );
}

/**
 * The key visual at rest: the state as a glyph (or a ring that fills, with `ring`), a grabber that fills with
 * `progress`, and its words (the time). `tone` danger: a fault.
 */
export function NotchKey({ icon, ring, progress, tone = "accent", children }: { icon?: IconName; ring?: number; progress?: number | null; tone?: "accent" | "danger"; children?: ReactNode }) {
  const p = (v: number) => `${Math.round(Math.min(1, Math.max(0, v)) * 1000) / 10}%`;
  return (
    <span className={`notch-key${tone === "danger" ? " danger" : ""}`}>
      {ring !== undefined ? <span className="notch-ring" style={{ "--notch-p": p(ring) } as CSSProperties} /> : icon && <Icon name={icon} />}
      {progress !== undefined && progress !== null && <span className="notch-grab"><i style={{ width: p(progress) }} /></span>}
      {children !== undefined && <span className="notch-text">{children}</span>}
    </span>
  );
}
