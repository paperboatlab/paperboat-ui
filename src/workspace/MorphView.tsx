// Morph mode's two halves (morph.ts). Each app mounts <Morph> once, in its very first render (before any loading
// content, so the arriving card is the first thing painted), and marks its one main panel `data-focus` (the kit's
// <Panel focus>). Leaving (openElsewhere): the focus panel grows into the card at the window's full
// size, the bar, rails and other panels step aside, the next app's mark, name and file come up, then the page
// goes. Arriving (a page opened with ?morph=<app>): the card is there at the first paint, holds while the app isn't
// `ready` (a station starting: `say`; at most HOLD_MS, and not once `failed`, so the app's own error shows), then
// shrinks into this app's focus panel as its other panels come in. Reduced motion: the whole window fades out
// to the card at full size and in from it, no movement. Dialogs stay above it.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MARK_DATA } from "../icons/marks.ts";
import { Spinner } from "../icons/Spinner.tsx";
import {
  arrival,
  backOf,
  box,
  type ClickMode,
  fileClick,
  type FileClick,
  fullRect,
  markAt,
  morphUrl,
  isPbr,
  SHIFT,
  wayOut,
  withoutMorph,
  type AppEntry,
  type BackTo,
  type OpenMode,
  type Rect,
} from "./morph.ts";

/** Where a file goes: the app (its manifest name and label) and the file, for the card. */
export type MorphTarget = { app: string; label: string; file?: string };

const GROW_MS = 340,
  SHRINK_MS = 420,
  FADE_OUT_MS = 160,
  FADE_IN_MS = 200,
  FOCUS_WAIT_MS = 5000,
  HOLD_MS = 20_000;
// The seam: the next page's first frame is its document's own ground, before its script draws anything (no browser
// holds the old frame across ports), so the page leaving ends on exactly that and the page arriving starts from it.
const SEAM_MS = 120;
// a navigation that never happens (the page said it has unsaved work and the user stayed): the window comes back
const STAYED_MS = 4000;
const EASE = "cubic-bezier(.65, 0, .25, 1)"; // --ease
const FOCUS = "[data-focus]",
  PARTS = ".bar, .rail, .page-rail, .panel";

let leave: ((url: string, to: MorphTarget) => Promise<void>) | null = null;

// Back through a morph (paperboat-ui#129): the arriving page keeps the page it came from in `history.state` (an app
// that calls replaceState keeps history.state), and the page a morph left is marked, so coming back to it by Back
// lands with its card as a morph does.
const BACK = "pbMorphBack",
  LEFT = "pbMorphLeft";
const stateOf = (): Record<string, unknown> =>
  history.state && typeof history.state === "object" ? history.state : {};
const backTo = () => stateOf()[BACK] as BackTo | undefined;
const backArrival = () =>
  typeof performance !== "undefined" &&
  !!stateOf()[LEFT] &&
  (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "back_forward";
const editable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * Open another app's page (its server's `paperboat app open <app> <workspace> --no-open` url, `?open=<file>`): in
 * this window by a morph, or (`mode` "window", or no <Morph> mounted) in a new window as before. Settle unsaved
 * work first (the kit's Unsaved, as switching workspace does): the window leaves this page. Rejects, and the
 * window stays as it was, when the other app's page doesn't answer.
 */
export async function openElsewhere(url: string, to: MorphTarget, mode: OpenMode = "morph") {
  if (mode === "morph" && leave) return leave(url, to);
  window.open(url, to.label); // named: the Launcher opens it as that app's window
}

/**
 * This page at another address of its own, loaded again (Simplicial on another station, `?station=`). A page a morph
 * brought here keeps the way back through it: the load takes this history entry's place with its `history.state`, as
 * a new entry's state would be empty and Alt Left would do nothing (QA of Morph mode, B1). Any other page goes there
 * as a new entry, as `location.assign` does.
 */
export function reloadAt(href: string) {
  if (!backTo()) return location.assign(href);
  history.replaceState(history.state, "", href);
  location.reload();
}

// What is opening in another app now: the same ask again while it opens, or just after it went (a double click's
// clicks: the tree hears click, click and dblclick), is that one opening, never a second window (QA of Morph mode, B4).
const AGAIN_MS = 800;
let opening: { key: string; at: number; busy: boolean; done: Promise<void> } | null = null;

/**
 * Open another app's page, the one way every app does it (QA of Morph mode, B3, B4): settle unsaved work (`before`;
 * false stays), ask its server for the page (`page`: `paperboat app open <app> <folder> --no-open`'s url, a file's
 * `?open=` with it), then this window morphs into it or a new one opens, as the setting says (`mode`). The well's
 * Open in Malachite, a file of another app, Switch app…: none opens a window of its own. Asked again for the same app
 * and `path` (by default the file) while it opens or within a double click after it went, it is the same opening.
 */
export function openInApp(
  to: MorphTarget,
  page: () => Promise<{ url: string }>,
  {
    mode,
    before,
    path = to.file ?? "",
  }: {
    mode?: OpenMode;
    before?: () => Promise<boolean>;
    /** What is opened there (a file's path in the workspace), for telling the same ask again; the file by default. */
    path?: string;
  } = {},
): Promise<void> {
  const key = `${to.app}\n${path}`,
    now = Date.now();
  if (opening && opening.key === key && (opening.busy || now - opening.at < AGAIN_MS)) return opening.done;
  let went = false;
  const done = (async () => {
    if (before && !(await before())) return;
    const { url } = await page();
    await openElsewhere(url, to, mode);
    went = true;
  })();
  const o = { key, at: now, busy: true, done };
  opening = o;
  // one that didn't go (a save refused, a page that didn't answer) holds nothing back: the next press is a new ask
  const over = () => {
    o.busy = false;
    o.at = Date.now();
    if (!went && opening === o) opening = null;
  };
  done.then(over, over);
  return done;
}

/**
 * A click on a file of the workspace, the one call every app makes (paperboat-ui#129; which way it goes: `fileClick`):
 * here (`here`), or in its app (`openInApp`): `before` (settle unsaved work; false stays), `openIn` (the app's server:
 * `paperboat app open <app> <workspace> --no-open`, `?open=<file>`), then a morph or a new window (`mode`). `here`
 * gets `other` for another app's file, to show it read only with Open in <app> above it (`other.app`) or with the words
 * why that app can't open it yet (`other.words`). `click` is the setting (settings.json `otherFiles`); `explicit`, the
 * user named the app (Open in …, Switch app…, a run card's Open). An example opens another app's file there too: the
 * CLI starts that app on the example as the example (QA of Morph mode, X1, X3). A `.pbr` opens in the app that wrote
 * it (`resultsOwner`): `originOf` reads its manifest's `origin.app` (`pbrHead` on the file's address); without it, or
 * when the read fails, it opens here.
 */
export async function openAnywhere(
  path: string,
  {
    apps,
    self,
    here,
    openIn,
    mode,
    before,
    originOf,
    click,
    explicit,
  }: {
    apps: readonly AppEntry[];
    self: string;
    here: (path: string, other?: Extract<FileClick, { go: "here" }>) => void;
    openIn: (app: string, path: string) => Promise<{ url: string }>;
    mode?: OpenMode;
    before?: () => Promise<boolean>;
    /** A `.pbr`'s `origin.app`, from its manifest (`(await pbrHead(urlOf(path)))?.app`). */
    originOf?: (path: string) => Promise<string | undefined>;
    click?: ClickMode;
    explicit?: boolean;
  },
) {
  const origin = isPbr(path) && originOf ? await originOf(path).catch(() => undefined) : undefined;
  const to = fileClick(path, { apps, self, click, explicit, origin });
  if (to.go === "here") return to.app || to.words ? here(path, to) : here(path);
  return openInApp(
    { app: to.app.name, label: to.app.label, file: path.split(/[\\/]/).pop() },
    () => openIn(to.app.name, path),
    { mode, before, path },
  );
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
const full = () => fullRect(window.innerWidth, window.innerHeight);
const focusPanel = () => [...document.querySelectorAll(FOCUS)].find((e) => e.getBoundingClientRect().width > 0);
/** Everything that steps aside: the outermost bar, rails and panels apart from the focus panel and what holds it. */
function parts(focus: Element, overlay: Element | null) {
  const all = [...document.querySelectorAll(PARTS)].filter(
    (e) => !e.contains(focus) && !focus.contains(e) && !overlay?.contains(e) && e.getBoundingClientRect().width > 0,
  );
  return all.filter((e) => !all.some((o) => o !== e && o.contains(e)));
}
const run = (el: Element, frames: Keyframe[], ms: number, opt: KeyframeAnimationOptions = {}) =>
  el.animate(frames, { duration: ms, easing: EASE, fill: "both", ...opt });

/** `whole`: the card covers the whole window (arriving, reduced motion, no focus panel): its ground is the frame's. */
type Card = MorphTarget & { at: Rect; arriving: boolean; whole: boolean; mark: string | null };

export function Morph({
  app,
  label,
  ready = true,
  failed = false,
  say,
  before,
}: {
  /** This app (its manifest name) and its label, for the card it arrives on. */
  app: string;
  label: string;
  /** False while the app can't show its focus panel's content yet (a station starting): the card holds. */
  ready?: boolean;
  /** It won't be ready (the station failed): the card lands at once, so the app's own error shows. */
  failed?: boolean;
  /** What is happening while not ready ("Starting the station"). */
  say?: string;
  /** Before Back leaves through a morph: settle unsaved work as the app's own morphs do (save; false: stay here). */
  before?: () => Promise<boolean>;
}) {
  const settle = useRef(before);
  settle.current = before;
  const [card, setCard] = useState<Card | null>(() => {
    const a = typeof location === "undefined" ? null : (arrival(location.search) ?? (backArrival() ? {} : null));
    return a
      ? {
          app,
          label,
          file: a.file,
          at: full(),
          arriving: true,
          whole: true,
          mark: MARK_DATA[app] ?? markAt(location.href, app),
        }
      : null;
  });
  const root = useRef<HTMLDivElement>(null),
    frame = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null),
    mid = useRef<HTMLDivElement>(null);
  const going = useRef<{
    parts: Element[];
    answered: Promise<unknown>;
    nav: () => void;
    done: (e?: Error) => void;
  } | null>(null);
  const stayed = useRef(0);

  // a reload or a link copied from here is no morph; the page it came from stays in history.state, for Back
  useEffect(() => {
    if (card?.arriving && arrival(location.search)) {
      history.replaceState(
        { ...stateOf(), [BACK]: backOf(location.search, location.href) ?? undefined },
        "",
        location.pathname + withoutMorph(location.search) + location.hash,
      );
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // the window leaves for `url` (its page answering first), then `nav` goes there
    const start = (url: string, to: MorphTarget, nav: () => void) =>
      new Promise<void>((resolve, reject) => {
        if (going.current) return resolve();
        const focus = reduced() ? undefined : focusPanel();
        going.current = {
          parts: focus ? parts(focus, null) : [],
          nav,
          answered: fetch(url, { mode: "no-cors", cache: "no-store" }), // the page is there before the window leaves for it
          done: (e) => (e ? reject(e) : resolve()),
        };
        setCard({
          ...to,
          at: focus ? rectOf(focus) : full(),
          arriving: false,
          whole: !focus,
          mark: MARK_DATA[to.app] ?? markAt(url, to.app, location.href),
        });
      });
    leave = (url, to) =>
      start(url, to, () => {
        history.replaceState({ ...stateOf(), [LEFT]: true }, "");
        location.assign(morphUrl(url, to.app, location.href, { app, label, url: location.href }));
      });
    // Alt Left and the mouse's back button, on a page a morph brought here: back through the morph (a page no longer
    // answering, its server stopped, leaves the window as it is)
    const back = (e: Event) => {
      const b = backTo();
      if (!b || e.defaultPrevented) return;
      e.preventDefault();
      if (e.type === "mousedown" || going.current) return;
      // unsaved work first, as a forward morph settles it (a save that fails stays here, its toast says why)
      void Promise.resolve(settle.current ? settle.current() : true)
        .then(async (ok) => {
          if (ok) await start(b.url, { app: b.app, label: b.label }, () => history.back());
        })
        .catch(() => {});
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !editable(e.target)) back(e);
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) back(e);
    };
    // a page the window comes back to from the back-forward cache: as a page arriving by Back
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted || !stateOf()[LEFT]) return;
      clearTimeout(stayed.current);
      going.current = null;
      setCard({
        app,
        label,
        at: full(),
        arriving: true,
        whole: true,
        mark: MARK_DATA[app] ?? markAt(location.href, app),
      });
    };
    addEventListener("keydown", onKey);
    addEventListener("mousedown", onMouse);
    addEventListener("mouseup", onMouse);
    addEventListener("pageshow", onShow);
    return () => {
      leave = null;
      removeEventListener("keydown", onKey);
      removeEventListener("mousedown", onMouse);
      removeEventListener("mouseup", onMouse);
      removeEventListener("pageshow", onShow);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // while the card is up, panels stepping aside or coming in past the window's edge add no scrollbar
  const up = !!card;
  useEffect(() => {
    if (!up) return;
    const html = document.documentElement,
      was = html.style.overflow;
    html.style.overflow = "clip";
    return () => {
      html.style.overflow = was;
    };
  }, [up]);

  // leaving: grow, then go
  useLayoutEffect(() => {
    const g = going.current;
    if (!card || card.arriving || !g || !root.current || !frame.current) return;
    const anims: Animation[] = [];
    const back = () => {
      anims.forEach((a) => a.cancel());
      going.current = null;
      setCard(null);
    };
    const go = () => {
      g.nav();
      g.done();
      stayed.current = window.setTimeout(back, STAYED_MS);
    };
    const fail = (e: unknown) => {
      back();
      g.done(e instanceof Error ? e : new Error(String(e)));
    };
    // to the seam: the window all ground, the card's edge and words gone into it
    const seam = () =>
      Promise.all([
        run(root.current!, [{}, { backgroundColor: "var(--surface-ground)" }], SEAM_MS, { easing: "linear" }).finished, // from what it shows now: a whole-window card is on the panel ground already
        run(frame.current!, [{}, { borderColor: "transparent" }], SEAM_MS, { easing: "linear" }).finished,
        run(mid.current!, [{}, { opacity: 0 }], SEAM_MS, { easing: "linear" }).finished,
      ]);
    const after = (moves: Animation[]) =>
      void Promise.all([g.answered, ...moves.map((a) => a.finished)])
        .then(seam)
        .then(go, fail);
    if (reduced()) {
      // the whole window fades to the seam, no movement
      anims.push(run(root.current, [{ opacity: 0 }, { opacity: 1 }], FADE_OUT_MS, { easing: "linear" }));
      return after(anims);
    }
    const to = full();
    anims.push(
      run(frame.current, [box(card.at), box(to)], GROW_MS),
      run(fill.current!, [{ opacity: 0 }, { opacity: 1 }], GROW_MS * 0.6),
      run(
        mid.current!,
        [
          { opacity: 0, transform: "translate(-50%, -46%)" },
          { opacity: 1, transform: "translate(-50%, -50%)" },
        ],
        GROW_MS * 0.55,
        { delay: GROW_MS * 0.45, easing: "ease-out" },
      ),
      ...g.parts.map((p) =>
        run(
          p,
          [
            { opacity: 1, transform: "none" },
            { opacity: 0, transform: SHIFT[wayOut(rectOf(p), card.at)] },
          ],
          GROW_MS * 0.8,
        ),
      ),
    );
    after(anims);
  }, [card]);

  // arriving: from the seam, the card comes up (its edge, the window's frame round it, its words); with reduced
  // motion the window stays at the seam until it lands
  // once the page has painted its first frame (a page's start keeps its main thread busy: an animation begun with it
  // would be over before it is seen)
  useEffect(() => {
    if (!card?.arriving || reduced()) return;
    let raf = requestAnimationFrame(
      () =>
        (raf = requestAnimationFrame(() => {
          if (!root.current || !frame.current || !mid.current) return;
          root.current.classList.add("up");
          run(
            root.current,
            [{ backgroundColor: "var(--surface-ground)" }, { backgroundColor: "var(--surface-panel)" }],
            SEAM_MS,
            { easing: "linear" },
          );
          run(frame.current, [{ borderColor: "transparent" }, { borderColor: "var(--line)" }], SEAM_MS, {
            easing: "linear",
          });
          run(mid.current, [{ opacity: 0 }, { opacity: 1 }], SEAM_MS * 1.5, { easing: "linear" });
        })),
    );
    return () => cancelAnimationFrame(raf);
  }, [card?.arriving]); // eslint-disable-line react-hooks/exhaustive-deps

  // arriving: hold while not ready (at most HOLD_MS; a failure lands at once), then shrink into the focus panel
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!card?.arriving) return;
    const t = setTimeout(() => setHeld(true), HOLD_MS);
    return () => clearTimeout(t);
  }, [card?.arriving]);
  const landing = ready || failed || held;
  useEffect(() => {
    if (!card?.arriving || !landing || !root.current || !frame.current) return;
    let raf = 0,
      stop = false;
    const anims: Animation[] = [];
    const t0 = performance.now();
    // the card goes first: undone, its animations would draw it full size again for a frame. Unless the window leaves
    // already: a switch that began meanwhile has the card now, and takes it to its end (#658)
    const done = () => {
      const leaves = !!going.current;
      if (root.current && !leaves) root.current.hidden = true;
      anims.forEach((a) => a.cancel());
      if (!leaves) setCard(null);
    };
    const land = () => {
      if (stop) return;
      const focus = focusPanel();
      if (!focus && performance.now() - t0 < FOCUS_WAIT_MS) {
        raf = requestAnimationFrame(land);
        return;
      }
      if (!focus || reduced()) {
        anims.push(run(root.current!, [{ opacity: 1 }, { opacity: 0 }], FADE_IN_MS, { easing: "linear" }));
        void anims[0].finished.then(done, () => {});
        return;
      }
      const at = rectOf(focus);
      // from wherever the card is (up, or still at the seam when the page was ready before its first frames)
      anims.push(
        run(root.current!, [{}, { backgroundColor: "transparent" }], SHRINK_MS * 0.5),
        run(frame.current!, [{ ...box(card.at) }, { ...box(at), borderColor: "var(--line)" }], SHRINK_MS, {
          delay: 40,
        }),
        run(mid.current!, [{}, { opacity: 0 }], SHRINK_MS * 0.4),
        run(fill.current!, [{ opacity: 1 }, { opacity: 0 }], SHRINK_MS * 0.7, { delay: SHRINK_MS * 0.3 }),
        ...parts(focus, root.current).map((p, i) =>
          run(
            p,
            [
              { opacity: 0, transform: SHIFT[wayOut(rectOf(p), at)] },
              { opacity: 1, transform: "none" },
            ],
            SHRINK_MS,
            { delay: SHRINK_MS * 0.06 + i * 8 },
          ),
        ),
      );
      void Promise.all(anims.map((a) => a.finished)).then(done, () => {});
    };
    land();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
    };
  }, [card?.arriving, landing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!card || typeof document === "undefined") return null;
  return createPortal(
    <div ref={root} className={`morph${card.whole ? " whole" : ""}${card.arriving ? " arriving" : ""}`} aria-hidden>
      <div ref={frame} className="morph-card" style={box(card.at)}>
        <div ref={fill} className="morph-fill" />
        <div ref={mid} className="morph-mid">
          {/* its box is there from the first frame: nothing moves while the picture comes */}
          <span className="morph-mark">{card.mark && <img src={card.mark} alt="" draggable={false} />}</span>
          <b>{card.label}</b>
          {card.file && <span>{card.file}</span>}
          {card.arriving && !landing && say && (
            <span className="morph-say">
              <Spinner size={14} />
              {say}
            </span>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
