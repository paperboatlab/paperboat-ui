// Morph mode's two halves (morph.ts). Each app mounts <Morph> once and marks its one main panel `data-focus`
// (the kit's <Panel focus>). Leaving (openElsewhere): the focus panel grows into the card at the window's full
// size, the bar, rails and other panels step aside, the next app's mark, name and file come up, then the page
// goes. Arriving (a page opened with ?morph=1): the card is there at the first paint, holds while the app isn't
// `ready` (a station starting: `say`), then shrinks into this app's focus panel as its other panels come in.
// Reduced motion: a cross-fade, no movement.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { markUrl } from "../AppMark.tsx";
import { APPS, FRAMES, type App } from "../fold.ts";
import { Spinner } from "../Spinner.tsx";
import { arrival, box, fullRect, morphUrl, SHIFT, wayOut, withoutMorph, type OpenMode, type Rect } from "./morph.ts";

/** Where a file goes: the app (its manifest name and label) and the file, for the card. */
export type MorphTarget = { app: string; label: string; file?: string };

const GROW_MS = 340, SHRINK_MS = 420, FADE_OUT_MS = 160, FADE_IN_MS = 200, FOCUS_WAIT_MS = 5000;
// a navigation that never happens (the page said it has unsaved work and the user stayed): the window comes back
const STAYED_MS = 4000;
const EASE = "cubic-bezier(.65, 0, .25, 1)";  // --ease
const FOCUS = "[data-focus]", PARTS = ".bar, .rail, .page-rail, .panel";

let leave: ((url: string, to: MorphTarget) => void) | null = null;

/**
 * Open another app's page (its server's `paperboat app open <app> <workspace> --no-open` url, `?open=<file>`): in
 * this window by a morph, or (`mode` "window", or no <Morph> mounted) in a new window as before. Save first: a
 * page that still holds unsaved work asks on leaving, after the morph has started.
 */
export function openElsewhere(url: string, to: MorphTarget, mode: OpenMode = "morph") {
  if (mode === "morph" && leave) leave(url, to);
  else window.open(url, to.label);  // named: the Launcher opens it as that app's window
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const rectOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const full = () => fullRect(window.innerWidth, window.innerHeight);
const focusPanel = () => [...document.querySelectorAll(FOCUS)].find((e) => e.getBoundingClientRect().width > 0);
/** Everything that steps aside: the outermost bar, rails and panels apart from the focus panel and what holds it. */
function parts(focus: Element, overlay: Element | null) {
  const all = [...document.querySelectorAll(PARTS)].filter((e) => !e.contains(focus) && !focus.contains(e) && !overlay?.contains(e) && e.getBoundingClientRect().width > 0);
  return all.filter((e) => !all.some((o) => o !== e && o.contains(e)));
}
const run = (el: Element, frames: Keyframe[], ms: number, opt: KeyframeAnimationOptions = {}) =>
  el.animate(frames, { duration: ms, easing: EASE, fill: "both", ...opt });

type Card = MorphTarget & { at: Rect; arriving: boolean };

export function Morph({ app, label, ready = true, say }: {
  /** This app (its manifest name) and its label, for the card it arrives on. */
  app: string;
  label: string;
  /** False while the app can't show its focus panel's content yet (a station starting): the card holds. */
  ready?: boolean;
  /** What is happening while not ready ("Starting the station"). */
  say?: string;
}) {
  const [card, setCard] = useState<Card | null>(() => {
    const a = typeof location === "undefined" ? null : arrival(location.search);
    return a ? { app, label, file: a.file, at: full(), arriving: true } : null;
  });
  const root = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null), mid = useRef<HTMLDivElement>(null);
  const going = useRef<{ url: string; focus: Element | null; parts: Element[] } | null>(null);

  // a reload or a link copied from here is no morph
  useEffect(() => { if (card?.arriving) history.replaceState(history.state, "", location.pathname + withoutMorph(location.search) + location.hash); }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    leave = (url, to) => {
      if (going.current) return;
      const focus = focusPanel() ?? null;
      going.current = { url, focus, parts: focus ? parts(focus, null) : [] };
      setCard({ ...to, at: focus ? rectOf(focus) : full(), arriving: false });
    };
    return () => { leave = null; };
  }, []);

  // leaving: grow, then go
  useLayoutEffect(() => {
    const g = going.current;
    if (!card || card.arriving || !g || !root.current || !frame.current) return;
    const anims: Animation[] = [];
    const go = () => {
      location.assign(morphUrl(g.url, location.href));
      setTimeout(() => { anims.forEach((a) => a.cancel()); going.current = null; setCard(null); }, STAYED_MS);
    };
    if (reduced()) {
      anims.push(run(root.current, [{ opacity: 0 }, { opacity: 1 }], FADE_OUT_MS, { easing: "linear" }));
      void anims[0].finished.then(go, () => {});
      return;
    }
    const to = full();
    anims.push(
      run(frame.current, [box(card.at), box(to)], GROW_MS),
      run(fill.current!, [{ opacity: 0 }, { opacity: 1 }], GROW_MS * 0.6),
      run(mid.current!, [{ opacity: 0, transform: "translate(-50%, -46%)" }, { opacity: 1, transform: "translate(-50%, -50%)" }], GROW_MS * 0.55, { delay: GROW_MS * 0.45, easing: "ease-out" }),
      ...g.parts.map((p) => run(p, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: SHIFT[wayOut(rectOf(p), card.at)] }], GROW_MS * 0.8)),
    );
    void Promise.all(anims.map((a) => a.finished)).then(go, () => {});
  }, [card]);

  // arriving: hold while not ready, then shrink into the focus panel
  useEffect(() => {
    if (!card?.arriving || !ready || !root.current || !frame.current) return;
    let raf = 0, stop = false;
    const anims: Animation[] = [];
    const t0 = performance.now();
    const done = () => { anims.forEach((a) => a.cancel()); setCard(null); };
    const land = () => {
      if (stop) return;
      const focus = focusPanel();
      if (!focus && performance.now() - t0 < FOCUS_WAIT_MS) { raf = requestAnimationFrame(land); return; }
      if (!focus || reduced()) {
        anims.push(run(root.current!, [{ opacity: 1 }, { opacity: 0 }], FADE_IN_MS, { easing: "linear" }));
        void anims[0].finished.then(done, () => {});
        return;
      }
      const at = rectOf(focus);
      root.current!.style.background = "transparent";
      anims.push(
        run(frame.current!, [box(card.at), box(at)], SHRINK_MS, { delay: 40 }),
        run(mid.current!, [{ opacity: 1 }, { opacity: 0 }], SHRINK_MS * 0.4),
        run(fill.current!, [{ opacity: 1 }, { opacity: 0 }], SHRINK_MS * 0.7, { delay: SHRINK_MS * 0.3 }),
        ...parts(focus, root.current).map((p, i) => run(p, [{ opacity: 0, transform: SHIFT[wayOut(rectOf(p), at)] }, { opacity: 1, transform: "none" }], SHRINK_MS, { delay: SHRINK_MS * 0.06 + i * 8 })),
      );
      void Promise.all(anims.map((a) => a.finished)).then(done, () => {});
    };
    land();
    return () => { stop = true; cancelAnimationFrame(raf); };
  }, [card?.arriving, ready]);  // eslint-disable-line react-hooks/exhaustive-deps

  if (!card || typeof document === "undefined") return null;
  const mark = (APPS as readonly string[]).includes(card.app) ? markUrl(card.app as App, FRAMES[card.app as App] + 1) : null;
  return createPortal(
    <div ref={root} className={`morph${card.arriving ? " arriving" : ""}`} aria-hidden>
      <div ref={frame} className="morph-card" style={box(card.at)}>
        <div ref={fill} className="morph-fill" />
        <div ref={mid} className="morph-mid">
          {mark && <img src={mark} width={56} height={56} alt="" draggable={false} />}
          <b>{card.label}</b>
          {card.file && <span>{card.file}</span>}
          {card.arriving && !ready && say && <span className="morph-say"><Spinner size={14} />{say}</span>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
