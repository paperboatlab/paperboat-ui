// Toasts: for work in the background and its end (ui-example.html §10, "Menus and toasts"; tokens
// --toast-*). The rules, so every app tells news the same way:
// - working: a spinner, stays until the same id is shown again as done or failed;
// - done: a check, leaves on its own after --toast-stay; its time stops while the pointer or focus is on it, and goes
//   on from where it stopped when they leave (it doesn't start again);
// - warning: the warning mark in ink (never red: nothing failed), leaves after --toast-stay-long;
// - failed: the error mark in red, a red border, read out as an alert, leaves after --toast-stay-long;
// - actions: up to two keys under the words (E2's Save, E3's Review), a follow-up, never a question; a toast
//   with one leaves after --toast-stay-long, using it dismisses the toast, and its entry in the bell keeps them. One
//   that says the first line of a longer refusal has Details before them (details.ts), all of it in a dialog;
// - none stays more than 10 s of its own time, the fade included (held, its time stops), and with more than two on
//   screen or waiting each stays shorter, a done toast never under 2 s, a failed or warning one never under 5 s;
// - at most four show, and the ones past that wait their turn, unseen and unannounced until they show: none is dropped
//   unseen. A waiting failed or warning toast goes ahead of the waiting done ones. A toast on screen keeps its place
//   until its own time ends or it is dismissed: news on an older id never pushes it back into the queue, and the free
//   places are filled from the queue (toastModel.ts onScreen). Working toasts take at most three places while another
//   waits or shows, so they never hold the queue up: the newest one on screen steps aside, with the same fade and
//   glide as any toast that leaves, and comes back when a place frees (toastModel.ts stayFor and onScreen;
//   paperboat-ui user issues, 2026-12-13, and their QA);
// - they stack bottom right and rise in on --glide; the ones above a new one glide up to make room, never jump, and it
//   rises in once the room is there; one that leaves fades out on --motion, then the ones above it glide down into its
//   place (none above it: nothing to glide, it is gone), whole pixels of a transform each frame, so nothing is laid
//   out again until the glide ends (a height that shrinks moves every toast above it by part of a pixel each frame,
//   and their text and borders shimmer). Glides that start while one runs join it: each toast goes on from where it
//   is, at the speed it has, to where all of them take it, so the stack moves on as one, never stopping or pulsing in
//   between;
// - none lies over a key of a dialog, the file preview, the hub's files or the Console: those that don't fit under it
//   wait, at once as it opens, and for the one that always shows it gets lower (dialogs/giveWay.ts). From a dialog Tab
//   goes on to a toast's keys, and closing one gives the focus back where it was;
// - its words stay in its box: the box is as high as they need while there is room, then they scroll in it, over its
//   Learn more and its keys, which stay in view (how high: dialogs/giveWay.ts, one rule with the room for them all);
// - every toast is kept in the history, the bar's Notifications key (a bell; a dot while some are unseen,
//   red while an unseen one failed), so one that left unread can be found again.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "../dialogs/Dialog.tsx";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { giveWay, onSurfaces, slotRoom, surfacesNow } from "../dialogs/giveWay.ts";
import { useInWindow } from "../dialogs/inWindow.ts";
import { useLearnMore } from "../help/HelpScope.tsx";
import { drawnDocs, watchDrawnDocs } from "../help/docsWindowModel.ts";
import { helpIdOf } from "../help/helpModel.ts";
import { setToasts, topModal } from "../dialogs/modal.ts";
import { Icon } from "../icons/Icon.tsx";
import { Key, RemoveKey } from "../controls/Key.tsx";
import { useFocusBack } from "../dialogs/focusBack.ts";
import { Spinner } from "../icons/Spinner.tsx";
import {
  ago,
  copiedToast,
  easing,
  failedToast,
  ms,
  nextToastId,
  onScreen,
  record,
  SHOWN_MAX,
  stayFor,
  timeLeft,
  type Note,
  type NoteAction,
  type ToastState,
} from "./toastModel.ts";
import { type Details, onDetails } from "./details.ts";
import { onKitNews } from "./kitNews.ts";
import { copyText } from "../plainHttp.ts";

export type Toast = {
  id: number;
  title: string;
  detail?: string;
  state?: ToastState;
  actions?: NoteAction[];
  help?: string;
  msg?: string;
  closed?: () => void;
};
export type { Note, NoteAction };

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [log, setLog] = useState<Note[]>([]);
  const [seenAt, setSeenAt] = useState(0);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  /** Shows a toast, or updates the one with the same id, and keeps it in the history. Returns its id. */
  const show = useCallback((t: Omit<Toast, "id"> & { id?: number }) => {
    const id = t.id ?? nextToastId();
    setToasts((all) =>
      all.some((x) => x.id === id) ? all.map((x) => (x.id === id ? { ...t, id } : x)) : [...all, { ...t, id }],
    );
    setLog((l) => record(l, { ...t, id, at: Date.now() }));
    return id;
  }, []);
  // what the kit's own parts say with no app code between (a setting that couldn't be saved, kitNews.ts)
  useEffect(() => onKitNews(show), [show]);
  const markSeen = useCallback(() => setSeenAt(Date.now()), []);
  const clearLog = useCallback(() => setLog([]), []);
  /** Something the user asked for failed: "Couldn't do that" (or `title`) and the error's words; it stays. Fits
   *  straight into a promise's catch: `api.save(p).catch(fail)`. */
  const fail = useCallback((e: unknown, title?: string) => show(failedToast(e, title)), [show]);
  /** Put `text` on the clipboard and say so ("Path copied"), or fail where the browser refuses. */
  const copy = useCallback(
    (text: string, what: string) =>
      copyText(text).then((copied) => {
        if (copied) show(copiedToast(text, what));
        else fail(new Error("The browser didn't allow the copy"));
      }),
    [show, fail],
  );
  return { toasts, show, dismiss, log, seenAt, markSeen, clearLog, fail, copy };
}

function Mark({ state }: { state?: ToastState }) {
  if (state === "working") return <Spinner />;
  if (state === "done") return <Icon name="check" className="toast-mark" />;
  if (state === "warning") return <Icon name="warning" className="toast-mark warn" />;
  if (state === "failed") return <Icon name="error" className="toast-mark" />;
  return null;
}

/** Learn more: the message's page in the docs (its `help`, or its `msg` in the DocsScope's docs). With a docs window it
 *  opens there, from the app's own export, as F1 does for that id; else in the browser. A link that is no help page of
 *  the docs stays a link. */
function More({ note }: { note: { help?: string; msg?: string } }) {
  const help = useLearnMore(note);
  const docs = useSyncExternalStore(watchDrawnDocs, drawnDocs, drawnDocs);
  if (!help) return null;
  // by the link, not `msg`: a failure the server refused keeps the app's `msg` and links the server's message
  const id = helpIdOf(help);
  return docs && id ? (
    <button type="button" className="toast-more" onClick={() => void docs.open(id)}>
      Learn more
    </button>
  ) : (
    <a className="toast-more" href={help} target="_blank" rel="noopener noreferrer">
      Learn more
    </a>
  );
}

function Actions({ actions, after }: { actions?: NoteAction[]; after?: () => void }) {
  if (!actions?.length) return null;
  return (
    <span className="toast-acts">
      {actions.map((a) => (
        <Key
          key={a.label}
          size="sm"
          kind={a.primary ? "primary" : undefined}
          onClick={() => {
            a.run();
            after?.();
          }}
        >
          {a.label}
        </Key>
      ))}
    </span>
  );
}

// a token's time in ms, read when it is needed: reduced motion sets --motion and --glide to 0
const token = (name: string, fallback: number) =>
  ms(getComputedStyle(document.documentElement).getPropertyValue(name), fallback);

function ToastView({
  toast,
  shown,
  out,
  slot,
  onLeave,
}: {
  toast: Toast;
  /** How many toasts are on screen or waiting: with more, each stays shorter. */
  shown: number;
  /** It is on its way out: fading, then the ones above slide into its place. */
  out: boolean;
  slot: (el: HTMLDivElement | null) => void;
  onLeave: () => void;
}) {
  const [held, setHeld] = useState(false);
  // its time: `spent` before it was last held, `since` when it was shown, shown again with news, or let go. News
  // starts it again; a hold only stops it, and more toasts on screen shorten what is left of it
  const spent = useRef(0);
  const since = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: news (its state or keys) starts the time again
  useEffect(() => {
    spent.current = 0;
    since.current = Date.now();
  }, [toast.state, toast.actions]);
  const wasHeld = useRef(false);
  useEffect(() => {
    if (held === wasHeld.current) return;
    wasHeld.current = held;
    if (held) spent.current += Date.now() - since.current;
    else since.current = Date.now();
  }, [held]);
  const stay = stayFor(
    toast.state,
    toast.actions,
    shown,
    token("--toast-stay", 5000),
    token("--toast-stay-long", 10000),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: news restarts the wait (since, above)
  useEffect(() => {
    if (held || out || stay === null) return;
    // it starts to fade early enough to be gone at `stay`
    const t = setTimeout(onLeave, timeLeft(stay, token("--motion", 150), spent.current, since.current, Date.now()));
    return () => clearTimeout(t);
  }, [stay, held, out, onLeave, toast.state, toast.actions]);
  const hold = {
    onMouseEnter: () => setHeld(true),
    onMouseLeave: () => setHeld(false),
    onFocus: () => setHeld(true),
    onBlur: () => setHeld(false),
  };
  return (
    <div ref={slot} className={`toast-slot${out ? " out" : ""}`}>
      <div
        className={`toast${toast.state === "failed" ? " failed" : ""}`}
        role={toast.state === "failed" ? "alert" : "status"}
        {...hold}
      >
        <Mark state={toast.state} />
        <div>
          <div className="toast-text">
            <b>{toast.title}</b>
            {toast.detail && <small>{toast.detail}</small>}
          </div>
          <More note={toast} />
          <Actions actions={toast.actions} after={onLeave} />
        </div>
        <RemoveKey
          label="Dismiss"
          onClick={() => {
            toast.closed?.();
            onLeave();
          }}
        />
      </div>
    </div>
  );
}

/** The slots laid out, from the top down. */
const order = (slots: Map<number, HTMLDivElement>) =>
  [...slots.entries()]
    .filter(([, el]) => el.style.display !== "none")
    .sort(([, a], [, b]) => (a.compareDocumentPosition(b) & a.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

/** What a glide asks of some toasts: each element's offset goes from `from` (set at once, as the layout moved) by `by`
 *  (px). A close-up (`gone`: the toasts that faded out) goes from 0 down by their heights; then they are dismissed,
 *  and in the same frame the layout closes up as the glide comes off. Room for a new toast goes from its height to 0. */
type Glide = { moves: Map<HTMLDivElement, { from: number; by: number }>; gone?: Set<number> };

/** One element's way in the motion that runs: its offset goes from `at`, at speed `v` (px/ms), to `to`, over the
 *  motion's `long` ms. From rest (`eased`: the motion's first glide) on --ease; one that joins a running motion goes on
 *  from its speed in a cubic that ends still, so the stack never stops or pulses between two glides. */
type Way = { at: number; v: number; to: number; eased: boolean };

/** The one motion that runs; the toasts in `gone` are dismissed when it ends. */
type Motion = { start: number; long: number; moves: Map<HTMLDivElement, Way>; gone: Set<number> };

/** An element's offset and speed (px/ms) `s` (0..1 of the way) along its way. */
function along(m: Way, s: number, long: number, ease: (x: number) => number) {
  const way = m.to - m.at;
  if (m.eased) {
    const h = 1e-3;
    return {
      y: m.at + way * ease(s),
      v:
        (way * (ease(Math.min(1, s + h)) - ease(Math.max(0, s - h)))) /
        (Math.min(1, s + h) - Math.max(0, s - h)) /
        long,
    };
  }
  // the speed in, none out; one that already heads for its goal never overshoots it (a cubic would, past 3 × the way)
  const slope = m.v * long * way > 0 ? Math.sign(way) * Math.min(Math.abs(m.v * long), 3 * Math.abs(way)) : m.v * long;
  const s2 = s * s,
    s3 = s2 * s;
  const y = (2 * s3 - 3 * s2 + 1) * m.at + (s3 - 2 * s2 + s) * slope + (-2 * s3 + 3 * s2) * m.to;
  const dy = ((6 * s2 - 6 * s) * m.at + (3 * s2 - 4 * s + 1) * slope + (-6 * s2 + 6 * s) * m.to) / long;
  return { y, v: dy };
}
const easeToken = () => easing(getComputedStyle(document.documentElement).getPropertyValue("--ease"));

/** The toasts, bottom right: give it what useToasts returns. At most four show; the others wait their turn. A toast
 *  that leaves (its time is up, it was dismissed or used) fades, then the ones above it glide down into its place, and
 *  only then is it dismissed and the next waiting one shows. Glides add up, so toasts that leave or come while one
 *  runs move the stack on as one. */
export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  const stack = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    setToasts(stack.current);
    return () => setToasts(null);
  }, []);
  useSyncExternalStore(onSurfaces, surfacesNow, surfacesNow);
  /** How many have room beside what floats over the page. */
  const [most, setMost] = useState(SHOWN_MAX);
  const [out, setOut] = useState<ReadonlySet<number>>(new Set());
  const leaving = useRef(new Set<number>());
  const aside = useRef(new Set<number>()); // working toasts stepping aside for one that waits: not dismissed
  const back = useRef(new Map<number, number>()); // how often each stepped aside: it comes back as a new element
  const slots = useRef(new Map<number, HTMLDivElement>());
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss; // an app's new function on every render must not start every toast's time again
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = useCallback((run: () => void, after: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      run();
    }, after);
    timers.current.add(t);
  }, []);

  // the motion, drawn frame by frame in whole pixels; a glide that starts while it runs joins it
  const motion = useRef<Motion | null>(null);
  const frame = useRef(0);
  /** Toasts that are gone: hidden, and dismissed (or, a working one that stepped aside, left to wait and come back
   *  as a new element). */
  const finish = useCallback((ids: Iterable<number>) => {
    for (const id of ids) {
      const el = slots.current.get(id);
      if (el) el.style.display = "none";
      leaving.current.delete(id);
      if (aside.current.delete(id)) {
        slots.current.delete(id);
        back.current.set(id, (back.current.get(id) ?? 0) + 1);
      } else dismiss.current(id);
    }
    setOut(new Set(leaving.current));
  }, []);
  const draw = useCallback(() => {
    frame.current = 0;
    const m = motion.current;
    if (!m) return;
    const s = m.long > 0 ? (performance.now() - m.start) / m.long : 1;
    const ease = easeToken();
    if (s >= 1) {
      // over: the toasts that faded out go, and the layout closes up in this frame as the glide comes off
      motion.current = null;
      for (const el of m.moves.keys()) el.style.transform = "";
      finish(m.gone);
      return;
    }
    for (const [el, e] of m.moves) {
      const y = Math.round(along(e, s, m.long, ease).y);
      el.style.transform = y ? `translateY(${y}px)` : "";
    }
    frame.current = requestAnimationFrame(draw);
  }, [finish]);
  const glide = useCallback(
    (g: Glide) => {
      const now = performance.now(),
        long = token("--glide", 300),
        old = motion.current;
      // each toast goes on from where it is and at the speed it has, to where the glides running and this one take it
      const moves = new Map<HTMLDivElement, Way>();
      if (old) {
        const s = old.long > 0 ? Math.min(1, (now - old.start) / old.long) : 1;
        const ease = easeToken();
        for (const [el, e] of old.moves) {
          const { y, v } = along(e, s, old.long, ease);
          moves.set(el, { at: y, v, to: e.to, eased: false });
        }
      }
      for (const [el, m] of g.moves) {
        const e = moves.get(el) ?? { at: 0, v: 0, to: 0, eased: !old };
        moves.set(el, { ...e, at: e.at + m.from, to: e.to + m.from + m.by });
      }
      motion.current = { start: now, long, moves, gone: new Set([...(old?.gone ?? []), ...(g.gone ?? [])]) };
      if (!frame.current) draw();
    },
    [draw],
  );
  useEffect(() => {
    const all = timers.current;
    return () => {
      all.forEach(clearTimeout);
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, []);

  // faded out: every toast above glides down by the room it took
  const close = useCallback(
    (id: number) => {
      const moves = new Map<HTMLDivElement, { from: number; by: number }>();
      let down = 0;
      for (const [k, el] of order(slots.current).reverse()) {
        if (k === id) down = slotRoom(el);
        else if (down) moves.set(el, { from: 0, by: down });
      }
      // nothing above it: nothing to glide, it is gone at once
      if (moves.size) glide({ moves, gone: new Set([id]) });
      else finish([id]);
    },
    [glide, finish],
  );

  // where the focus was before it came to a toast: back there from one that is closed
  const before = useRef<Element | null>(null);
  const giveBack = () => {
    const to = before.current?.isConnected ? before.current : topModal()?.querySelector("[tabindex]");
    (to as HTMLElement | null | undefined)?.focus({ preventScroll: true });
  };

  const leave = useCallback(
    (id: number) => {
      if (leaving.current.has(id)) return;
      if (slots.current.get(id)?.contains(document.activeElement)) giveBack();
      leaving.current.add(id);
      setOut(new Set(leaving.current));
      later(() => close(id), token("--motion", 150));
    },
    [later, close],
  );
  // one function per toast, kept, so its timer isn't started again by a render
  const leaveOf = useRef(new Map<number, () => void>());
  const onLeave = (id: number) => {
    let f = leaveOf.current.get(id);
    if (!f) leaveOf.current.set(id, (f = () => leave(id)));
    return f;
  };
  useEffect(() => {
    for (const id of leaveOf.current.keys()) if (!toasts.some((t) => t.id === id)) leaveOf.current.delete(id);
  }, [toasts]);

  // at most SHOWN_MAX on screen, fewer where there is no room; the rest wait, not rendered (so not announced) until one
  // goes. The ones on screen keep their places: only free places are filled from the queue (onScreen)
  const on = useRef<ReadonlySet<number>>(new Set());
  const have = toasts.filter((t) => out.has(t.id) || slots.current.has(t.id)); // drawn now: leaving ones until gone
  const want = onScreen(
    toasts.filter((t) => !out.has(t.id)),
    on.current,
    most,
    have.filter((t) => out.has(t.id)).length,
  );
  const wanted = new Set(want.shown.map((t) => t.id));
  // a working toast onScreen no longer wants is still drawn, and steps aside below, as one that leaves does
  const drawn = new Set(have.map((t) => t.id));
  for (const t of want.entering.slice(0, Math.max(0, most - have.length))) drawn.add(t.id);
  const shown = toasts.filter((t) => drawn.has(t.id));
  const waiting = toasts.length - shown.length;
  const staying = shown.filter((t) => !out.has(t.id));
  useLayoutEffect(() => {
    on.current = new Set(staying.map((t) => t.id));
  });
  // a dialog opened over them, or their room got less: those it has no room for are gone in the same frame, and wait
  useLayoutEffect(() => {
    const over = shown.filter((t) => !wanted.has(t.id) && !leaving.current.has(t.id));
    if (shown.length - out.size <= most || !over.length) return;
    for (const t of over) aside.current.add(t.id);
    finish(over.map((t) => t.id));
  });
  // a working toast onScreen no longer wants steps aside, as one that leaves does, but isn't dismissed
  useEffect(() => {
    for (const id of slots.current.keys())
      if (!wanted.has(id) && !leaving.current.has(id) && toasts.some((t) => t.id === id)) {
        aside.current.add(id);
        leave(id);
      }
  });

  // the toasts drawn now, those that fade out too, fit in their room, and what floats over the page stays clear of them;
  // before a glide measures them
  useLayoutEffect(() => {
    const drawn = order(slots.current).map(([, el]) => el);
    setMost(stack.current ? Math.min(SHOWN_MAX, giveWay(stack.current, drawn)) : SHOWN_MAX);
  });
  useEffect(() => {
    const el = stack.current;
    return () => void (el && giveWay(el, []));
  }, []);

  // a toast that came in at the bottom: the ones above it are laid out higher by its room now, so they start where
  // they were and glide up, before this frame is painted
  const seen = useRef(new Set<number>());
  useLayoutEffect(() => {
    const all = order(slots.current);
    const fresh = all.filter(([id]) => !seen.current.has(id));
    seen.current = new Set(all.map(([id]) => id));
    if (!fresh.length || token("--glide", 300) <= 0) return;
    const moves = new Map<HTMLDivElement, { from: number; by: number }>();
    let up = 0;
    for (const [id, el] of [...all].reverse()) {
      if (fresh.some(([k]) => k === id)) up += slotRoom(el);
      else if (up) moves.set(el, { from: up, by: -up });
    }
    if (!moves.size) return;
    glide({ moves });
    // the newcomer rises in once there is room for it, not over the one that was at the bottom
    for (const [, el] of fresh) {
      const t = el.firstElementChild as HTMLElement | null;
      if (t) {
        t.style.animationDelay = `${token("--glide", 300)}ms`;
        t.style.animationFillMode = "backwards";
      }
    }
  });

  const [details, setDetails] = useState<Details | null>(null);
  useEffect(() => onDetails(setDetails), []);

  const box = (
    <div
      ref={stack}
      id={id}
      className="toasts"
      onFocus={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) before.current = e.relatedTarget;
      }}
    >
      {shown.map((t) => (
        <ToastView
          key={`${t.id}:${back.current.get(t.id) ?? 0}`}
          toast={t}
          shown={staying.length + waiting}
          out={out.has(t.id)}
          slot={(el) => void (el ? slots.current.set(t.id, el) : slots.current.delete(t.id))}
          onLeave={onLeave(t.id)}
        />
      ))}
    </div>
  );
  return (
    <>
      {box}
      {details &&
        createPortal(
          <Dialog
            type="sheet"
            title={details.title}
            onClose={() => setDetails(null)}
            actions={<Key onClick={() => setDetails(null)}>Close</Key>}
          >
            <pre className="toast-details">{details.text}</pre>
          </Dialog>,
          document.body, // over the dialog that is open, wherever the app draws its toasts
        )}
    </>
  );
}

/** The bar's Notifications key and its history: give it what useToasts returns. */
export function Notifications({
  log,
  seenAt,
  markSeen,
  clearLog,
}: {
  log: Note[];
  seenAt: number;
  markSeen: () => void;
  clearLog: () => void;
}) {
  const [open, setOpen] = useState(false);
  const pop = useRef<HTMLDivElement>(null);
  const key = useRef<HTMLButtonElement>(null);
  useDismiss(pop, () => setOpen(false), { enabled: open, triggerRef: key });
  useFocusBack(open);
  useInWindow(pop, "title", open);
  const unseen = open ? [] : log.filter((n) => n.at > seenAt);
  const failed = unseen.some((n) => n.state === "failed");
  const label = unseen.length
    ? `Notifications: ${unseen.length} unseen${failed ? ", one failed" : ""}`
    : "Notifications";
  const toggle = () => {
    setOpen((o) => !o);
    markSeen();
  };
  const now = Date.now();
  return (
    <span className="notes-anchor">
      <button
        ref={key}
        type="button"
        className={`key round${failed ? " failed" : ""}`}
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon name={unseen.length ? "bell-dot" : "bell"} />
      </button>
      {open && (
        <div ref={pop} className="popover notifications" role="dialog" aria-label="Notifications">
          <h3>
            Notifications
            {log.length > 0 && (
              <Key size="sm" kind="quiet" onClick={clearLog}>
                Clear
              </Key>
            )}
          </h3>
          {log.length ? (
            <ul>
              {log.map((n) => (
                <li key={n.id} className={n.state === "failed" ? "failed" : ""}>
                  <Mark state={n.state} />
                  <div>
                    <b>{n.title}</b>
                    {n.detail && <small>{n.detail}</small>}
                    <More note={n} />
                    <Actions actions={n.actions} after={() => setOpen(false)} />
                  </div>
                  <time dateTime={new Date(n.at).toISOString()}>{ago(n.at, now)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <div className="menu-note">Nothing yet: background work and its end show here.</div>
          )}
        </div>
      )}
    </span>
  );
}
