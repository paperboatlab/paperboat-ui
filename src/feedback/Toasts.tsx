// Toasts: for work in the background and its end (ui-example.html §10, "Menus and toasts"; tokens
// --toast-*). The rules, so every app tells news the same way:
// - working: a spinner, stays until the same id is shown again as done or failed;
// - done: a check, leaves on its own after --toast-stay, held while the pointer or focus is on it;
// - warning: the warning mark in ink (never red: nothing failed), leaves after --toast-stay-long;
// - failed: the error mark in red, a red border, read out as an alert, leaves after --toast-stay-long;
// - actions: up to two keys under the words (E2's Save, E3's Review), a follow-up, never a question; a toast
//   with one leaves after --toast-stay-long, using it dismisses the toast, and its entry in the bell keeps them;
// - none stays more than 10 s, and with more than two on screen each stays shorter; at most four show, and a new one
//   past that sends the oldest away (toastModel.ts stayFor and overflow; paperboat-ui user issues, 2026-12-13);
// - they stack bottom right and rise in on --glide; one that leaves fades out on --motion, then the ones above it
//   slide down on --glide, a transform, so nothing is laid out again until the slide ends (a height that shrinks
//   moves every toast above it by part of a pixel each frame, and their text and borders shimmer);
// - every toast is kept in the history, the bar's Notifications key (a bell; a dot while some are unseen,
//   red while an unseen one failed), so one that left unread can be found again.
import { useCallback, useEffect, useRef, useState } from "react";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { useLearnMore } from "../help/HelpScope.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Key, RemoveKey } from "../controls/Key.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import {
  ago,
  copiedToast,
  failedToast,
  ms,
  overflow,
  record,
  stayFor,
  type Note,
  type NoteAction,
  type ToastState,
} from "./toastModel.ts";

export type Toast = {
  id: number;
  title: string;
  detail?: string;
  state?: ToastState;
  actions?: NoteAction[];
  help?: string;
  msg?: string;
};
export type { Note, NoteAction };

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [log, setLog] = useState<Note[]>([]);
  const [seenAt, setSeenAt] = useState(0);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  /** Shows a toast, or updates the one with the same id, and keeps it in the history. Returns its id. */
  const show = useCallback((t: Omit<Toast, "id"> & { id?: number }) => {
    const id = t.id ?? Date.now() + Math.random();
    setToasts((all) =>
      all.some((x) => x.id === id) ? all.map((x) => (x.id === id ? { ...t, id } : x)) : [...all, { ...t, id }],
    );
    setLog((l) => record(l, { ...t, id, at: Date.now() }));
    return id;
  }, []);
  const markSeen = useCallback(() => setSeenAt(Date.now()), []);
  const clearLog = useCallback(() => setLog([]), []);
  /** Something the user asked for failed: "Couldn't do that" (or `title`) and the error's words; it stays. Fits
   *  straight into a promise's catch: `api.save(p).catch(fail)`. */
  const fail = useCallback((e: unknown, title?: string) => show(failedToast(e, title)), [show]);
  /** Put `text` on the clipboard and say so ("Path copied"), or fail if the clipboard refuses or there is none (a page
   *  served over plain http has no navigator.clipboard). */
  const copy = useCallback(
    (text: string, what: string) =>
      Promise.resolve()
        .then(() => navigator.clipboard.writeText(text))
        .then(
          () => {
            show(copiedToast(text, what));
          },
          (e) => {
            fail(e);
          },
        ),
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

/** Learn more: the message's page in the docs, in the browser (its `help`, or its `msg` in the DocsScope's docs). */
function More({ note }: { note: { help?: string; msg?: string } }) {
  const help = useLearnMore(note);
  return help ? (
    <a className="toast-more" href={help} target="_blank" rel="noopener noreferrer">
      Learn more
    </a>
  ) : null;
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
  /** How many toasts are on screen: with more, each stays shorter. */
  shown: number;
  /** It is on its way out: fading, then the ones above slide into its place. */
  out: boolean;
  slot: (el: HTMLDivElement | null) => void;
  onLeave: () => void;
}) {
  const [held, setHeld] = useState(false);
  // when its time started: shown, shown again with news, or let go by the pointer; more toasts on screen shorten
  // what is left of it, and never start it again
  const since = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: news (its state or keys) or a let-go starts the time again
  useEffect(() => {
    since.current = Date.now();
  }, [toast.state, toast.actions, held]);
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
    const t = setTimeout(onLeave, Math.max(0, stay - (Date.now() - since.current)));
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
          <b>{toast.title}</b>
          {toast.detail && <small>{toast.detail}</small>}
          <More note={toast} />
          <Actions actions={toast.actions} after={onLeave} />
        </div>
        <RemoveKey label="Dismiss" onClick={onLeave} />
      </div>
    </div>
  );
}

/** The toasts, bottom right: give it what useToasts returns. A toast that leaves (its time is up, it was dismissed or
 *  used, or a newer one pushed it out) fades, then the ones above it slide down into its place, and only then is it
 *  dismissed. Toasts that finish fading while a slide runs slide together after it. */
export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  const [out, setOut] = useState<ReadonlySet<number>>(new Set());
  const leaving = useRef(new Set<number>());
  const slots = useRef(new Map<number, HTMLDivElement>());
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss; // an app's new function on every render must not start every toast's time again
  const faded = useRef<number[]>([]); // faded out, waiting for their slide
  const sliding = useRef(false);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = useCallback((run: () => void, after: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      run();
    }, after);
    timers.current.add(t);
  }, []);
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach(clearTimeout);
  }, []);

  // the faded ones go: each toast above them slides down by their heights and the gaps above them, then they are
  // dismissed, and in the same frame the slide's transforms come off, so nothing moves when the layout closes up
  const slide = useCallback(() => {
    if (sliding.current || !faded.current.length) return;
    sliding.current = true;
    const going = new Set(faded.current.splice(0));
    const order = [...slots.current.entries()].sort(([, a], [, b]) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
    let down = 0;
    const moved: HTMLDivElement[] = [];
    for (const [id, el] of order.reverse()) {
      if (going.has(id)) down += el.offsetHeight + (parseFloat(getComputedStyle(el).marginTop) || 0);
      else if (down) {
        el.style.transition = "transform var(--glide)";
        el.style.transform = `translateY(${down}px)`;
        moved.push(el);
      }
    }
    const done = () => {
      for (const id of going) {
        const el = slots.current.get(id);
        if (el) el.style.display = "none";
        leaving.current.delete(id);
      }
      for (const el of moved) {
        el.style.transition = "none";
        el.style.transform = "";
      }
      void moved[0]?.offsetHeight; // laid out without the transforms before they may move again
      for (const el of moved) el.style.transition = "";
      for (const id of going) dismiss.current(id);
      setOut(new Set(leaving.current));
      sliding.current = false;
      slide();
    };
    if (moved.length) later(done, token("--glide", 300));
    else done();
  }, [later]);

  const leave = useCallback(
    (id: number) => {
      if (leaving.current.has(id)) return;
      leaving.current.add(id);
      setOut(new Set(leaving.current));
      later(
        () => {
          faded.current.push(id);
          slide();
        },
        token("--motion", 150),
      );
    },
    [later, slide],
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

  // at most SHOWN_MAX on screen: a new one past that sends the oldest away
  const staying = toasts.filter((t) => !out.has(t.id));
  useEffect(() => {
    for (const id of overflow(toasts.filter((t) => !leaving.current.has(t.id)))) leave(id);
  }, [toasts, leave]);

  return (
    <div className="toasts">
      {toasts.map((t) => (
        <ToastView
          key={t.id}
          toast={t}
          shown={staying.length}
          out={out.has(t.id)}
          slot={(el) => void (el ? slots.current.set(t.id, el) : slots.current.delete(t.id))}
          onLeave={onLeave(t.id)}
        />
      ))}
    </div>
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
