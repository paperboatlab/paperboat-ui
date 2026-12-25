// The docs window (paperboat-ui#380): F1, the Help menu's docs entry and Ctrl K (the app's commands: appDocs' `openDocs`)
// open the app's docs export in a window that floats over the app, the reader in a frame, read from the app's own server, so it works with no connection. The reader in it draws
// the window's one bar (WindowReader), by which it is moved; it is sized by its edges, keeps its place, closes with Esc
// and keeps its page: closed, it is only hidden. Over a dialog it stands beside it where there is room. Its state is
// appDocs' `docsWindow` (help/docsWindowModel.ts): F1 sends it to a help id's page and heading.
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { typing } from "../commands/commands.ts";
import { DialogHead } from "../dialogs/Dialog.tsx";
import { focusBackTo, focusPlace } from "../dialogs/focusBack.ts";
import { onSurfaces, surfacesNow, useGivesWay } from "../dialogs/giveWay.ts";
import { dialogCount, dialogOpen, topModal } from "../dialogs/modal.ts";
import {
  besideRect,
  DOCS_BAR,
  DOCS_CLOSE,
  DOCS_NARROW,
  EDGES,
  isRect,
  moveRect,
  pageFromMessage,
  placeWindow,
  resizeRect,
  type DocsWindowState,
  type DocsWindowStore,
  type Edge,
  type ReaderContentsFile,
  type Rect,
  type View,
} from "../help/docsWindowModel.ts";
import { Spinner } from "../icons/Spinner.tsx";
import { readStored, writeStored } from "../settings/storage.ts";
import { pageZoom } from "../theme/scale.ts";

/** Where the window's place is kept (localStorage: one app's own, as each app has its own port). */
const PLACE_KEY = "paperboat.docs-window";
/** How far an arrow key moves or sizes it. */
const STEP = 24;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

/** The docs window, once in the app's window. Nothing until it is first opened. */
export function DocsWindow({ docs }: { docs: DocsWindowStore }) {
  const state = useSyncExternalStore(docs.subscribe, docs.get);
  const opened = useRef(false);
  opened.current ||= state.open;
  return opened.current ? createPortal(<Floating docs={docs} state={state} />, document.body) : null;
}

/** The app's window as the docs window sees it, in the page's own pixels. */
function viewNow(): View {
  const zoom = pageZoom();
  const css = getComputedStyle(document.documentElement);
  const token = (name: string, usual: number) => parseFloat(css.getPropertyValue(name)) || usual;
  return {
    width: window.innerWidth / zoom,
    height: window.innerHeight / zoom,
    top: token("--bar-height", 56),
    gutter: token("--gutter", 14),
  };
}

/** The topmost dialog's card, in the page's own pixels. */
function dialogRect(): Rect | undefined {
  const scrim = topModal(),
    card = scrim?.matches("[aria-modal]") ? scrim : scrim?.querySelector("[aria-modal]");
  if (!card) return;
  const r = card.getBoundingClientRect(),
    zoom = pageZoom();
  return { x: r.left / zoom, y: r.top / zoom, w: r.width / zoom, h: r.height / zoom };
}

/** The accent as the app draws it now: the export is in its hub's colour, the window in the app's. */
const ACCENT = ["--accent", "--accent-text", "--accent-on-screen"];

/** Gives the page in the frame the app's light or dark and its accent. */
function dress(doc: Document) {
  const root = document.documentElement,
    theme = root.dataset.theme;
  if (theme && doc.documentElement.dataset.theme !== theme) doc.documentElement.dataset.theme = theme;
  const now = getComputedStyle(root);
  const values = ACCENT.map((name) => [name, now.getPropertyValue(name).trim()]).filter(([, value]) => value);
  const css = `:root, :root [data-accent] {${values.map(([name, value]) => `${name}: ${value} !important;`).join(" ")}}`;
  const style = doc.getElementById("pb-app-look") ?? doc.head.appendChild(doc.createElement("style"));
  style.id = "pb-app-look";
  if (style.textContent !== css) style.textContent = css;
}

/** The frame's document when it is the export's (same origin, loaded). */
function inside(frame: HTMLIFrameElement | null): Document | null {
  try {
    const doc = frame?.contentDocument;
    return doc && doc.URL !== "about:blank" ? doc : null;
  } catch {
    return null; // another origin: shown as it is
  }
}

const plainEscape = (e: KeyboardEvent) =>
  e.key === "Escape" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.isComposing;

/** What a pointer or a key in the frame's page does to the window. */
type Hand = {
  start: (at: { x: number; y: number }) => boolean;
  to: (at: { x: number; y: number }) => void;
  release: () => void;
  arrows: (key: string, target: EventTarget | null) => boolean;
};

function Floating({ docs, state }: { docs: DocsWindowStore; state: DocsWindowState }) {
  const box = useRef<HTMLElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [file, setFile] = useState<ReaderContentsFile | null>();
  // the reader in the frame draws a bar of its own, with ×: the window then has no head
  const [bar, setBar] = useState(false);
  // what the listeners in the frame's page do, with the window as it is now
  const hand = useRef<Hand>(null);
  const open = useRef(state.open);
  open.current = state.open;

  // its contents (the guide's name), read on the first opening; a failed read is tried again on the next
  useEffect(() => {
    if (!state.open || file) return;
    let live = true;
    void docs.contents().then((f) => live && setFile(f));
    return () => {
      live = false;
    };
  }, [state.open, docs]);

  // the frame goes somewhere only when it is sent (F1, the first opening): a link followed inside moves no address here
  const sent = useRef(0);
  useEffect(() => {
    const f = frame.current;
    if (!f || !state.at || sent.current === state.go) return;
    sent.current = state.go;
    const url = new URL(docs.url(state.at), location.href).href;
    // `replace`: no step of the app's own Back
    if (f.contentWindow) f.contentWindow.location.replace(url);
    else f.src = url;
  }, [state.go, state.at, file, docs]);

  // what the reader in the frame says: where a link followed there went, that it draws the bar, that its × was pressed
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const page = pageFromMessage(e.data),
        type = (e.data as { type?: unknown } | null)?.type;
      if (page) docs.moved(page);
      else if (type === DOCS_BAR) setBar(true);
      else if (type === DOCS_CLOSE) docs.hide();
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [docs]);

  // the app's theme or accent changed
  useEffect(() => {
    const again = () => {
      const doc = inside(frame.current);
      if (doc) dress(doc);
    };
    const watch = new MutationObserver(again);
    watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-accent", "data-app", "class", "style"],
    });
    return () => watch.disconnect();
  }, []);

  const loaded = () => {
    const doc = inside(frame.current),
      win = frame.current?.contentWindow;
    if (!doc || !win) return;
    // not a page of an export (the server's "not found"): the window's own head again
    if (!doc.querySelector('meta[name="malachite-reader"], .pb-reader-window')) setBar(false);
    dress(doc);
    moves(doc, win);
    // the page sets its theme itself once it has drawn, and again when the system's changes
    new (win as Window & typeof globalThis).MutationObserver(() => dress(doc)).observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    // keys in the page stay in its document: Esc and F1 close the window, unless the page took them (its search)
    win.addEventListener("keydown", (e) => {
      if (e.defaultPrevented) return;
      if (hand.current?.arrows(e.key, e.target)) return e.preventDefault();
      if (!(plainEscape(e) || e.key === "F1")) return;
      e.preventDefault();
      docs.hide();
    });
    if (open.current && box.current?.contains(document.activeElement)) win.focus();
  };

  // the reader's bar moves the window: the pointer's place in the frame's page made the app's
  const moves = (doc: Document, win: Window) => {
    const at = (e: PointerEvent) => {
      const r = frame.current?.getBoundingClientRect(),
        k = r ? r.width / win.innerWidth : 1;
      return { x: (r?.left ?? 0) + e.clientX * k, y: (r?.top ?? 0) + e.clientY * k };
    };
    doc.addEventListener("pointerdown", (e) => {
      const on = e.target as Element;
      if (e.button !== 0 || !on.closest(".pb-reader-window > .bar") || on.closest("button, a, input")) return;
      if (!hand.current?.start(at(e))) return;
      e.preventDefault(); // no text selected on the way
      on.setPointerCapture(e.pointerId);
      on.closest<HTMLElement>("[data-window-move]")?.focus({ preventScroll: true });
    });
    doc.addEventListener("pointermove", (e) => hand.current?.to(at(e)));
    for (const end of ["pointerup", "pointercancel"] as const) doc.addEventListener(end, () => hand.current?.release());
  };

  // opened or sent somewhere: the keys go to it, and back to where they were when it closes
  // where a person left it, and where it stands beside a dialog
  const [kept, setKept] = useState(() => readStored(PLACE_KEY, isRect));
  const keptNow = useRef(kept);
  keptNow.current = kept;
  const from = useRef<HTMLElement[]>([]);
  const [raisedAt, setRaisedAt] = useState(0);
  const [beside, setBeside] = useState<Rect>();
  useEffect(() => {
    if (!state.open) return setBeside(undefined);
    // F1 on a dialog's part brings the window over that dialog, or beside it; a dialog opened after it covers it
    setRaisedAt(dialogCount());
    const dialog = dialogRect(),
      now = viewNow();
    setBeside(
      dialog && now.width >= DOCS_NARROW ? besideRect(placeWindow(keptNow.current, now), dialog, now) : undefined,
    );
    if (!box.current?.contains(document.activeElement)) from.current = focusPlace();
    (frame.current ?? box.current)?.focus({ preventScroll: true });
  }, [state.open, state.go]);
  useEffect(() => {
    if (!state.open) return;
    return () => {
      const at = document.activeElement as HTMLElement | null;
      if (at && box.current?.contains(at)) at.blur();
      focusBackTo(from.current);
    };
  }, [state.open]);
  useSyncExternalStore(onSurfaces, surfacesNow);
  const raised = raisedAt > 0 && dialogCount() === raisedAt;

  // Esc closes it: on the window itself before anything under it, elsewhere when nothing else took the key
  useEffect(() => {
    if (!state.open) return;
    const within = (e: KeyboardEvent) => {
      if (!plainEscape(e) || !box.current?.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
      docs.hide();
    };
    const elsewhere = (e: KeyboardEvent) => {
      if (!plainEscape(e) || dialogOpen() || typing(e.target)) return;
      setTimeout(() => !e.defaultPrevented && docs.hide()); // once every other listener has had it
    };
    window.addEventListener("keydown", within, true);
    window.addEventListener("keydown", elsewhere);
    return () => {
      window.removeEventListener("keydown", within, true);
      window.removeEventListener("keydown", elsewhere);
    };
  }, [state.open, docs]);
  useGivesWay(box, state.open);

  // where it stands
  const [view, setView] = useState(viewNow);
  useEffect(() => {
    const resized = () => setView(viewNow());
    resized();
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  }, [state.open]);
  const own = placeWindow(kept, view);
  // beside the dialog it was opened over, until that closes
  if (beside && dialogCount() < raisedAt) setBeside(undefined);
  const rect = beside ?? own;
  const narrow = view.width < DOCS_NARROW;
  /** It stands at `next`; `done`, a person left it there: kept, at the size they gave it (beside a dialog, a move keeps
   *  the size it had). */
  const put = (next: Rect, sized: boolean, done: boolean) => {
    if (beside) setBeside(next);
    else setKept(next);
    if (!done) return;
    const left = !beside || sized ? next : { ...own, x: next.x, y: next.y };
    setKept(left);
    writeStored(PLACE_KEY, left);
  };

  const drag = useRef<{ x: number; y: number; rect: Rect; edge?: Edge; now?: Rect } | null>(null);
  const [dragging, setDragging] = useState(false);
  const start = ({ x, y }: { x: number; y: number }, edge?: Edge) => {
    if (narrow) return false;
    drag.current = { x, y, rect, edge };
    return true;
  };
  const to = ({ x, y }: { x: number; y: number }) => {
    const d = drag.current;
    if (!d) return;
    const zoom = pageZoom(),
      dx = (x - d.x) / zoom,
      dy = (y - d.y) / zoom;
    d.now = d.edge ? resizeRect(d.rect, d.edge, dx, dy, view) : moveRect(d.rect, dx, dy, view);
    put(d.now, !!d.edge, false);
  };
  const release = () => {
    if (drag.current?.now) put(drag.current.now, !!drag.current.edge, true);
    drag.current = null;
    setDragging(false);
  };
  const nudge = (key: string, edge?: Edge) => {
    const by = ARROWS[key];
    if (!by || narrow) return false;
    put(edge ? resizeRect(rect, edge, ...by, view) : moveRect(rect, ...by, view), !!edge, true);
    return true;
  };
  hand.current = {
    start,
    to,
    release,
    arrows: (key, target) => !!(target as Element | null)?.closest?.("[data-window-move]") && nudge(key),
  };

  // the head and the edges, the window's own
  const press = (e: ReactPointerEvent<HTMLElement>, edge?: Edge) => {
    if (
      e.button !== 0 ||
      (!edge && (e.target as Element).closest("button")) ||
      !start({ x: e.clientX, y: e.clientY }, edge)
    )
      return;
    e.preventDefault(); // no text selected on the way
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const dragged = {
    onPointerMove: (e: ReactPointerEvent) => to({ x: e.clientX, y: e.clientY }),
    onPointerUp: release,
    onPointerCancel: release,
  };
  const arrows = (e: ReactKeyboardEvent, edge?: Edge) => {
    if (e.target !== e.currentTarget || !nudge(e.key, edge)) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const guide = file?.title?.trim() || file?.contents.root.title || "";
  const classes = [
    "pb-docs-window",
    !state.open && "closed",
    raised && "raised",
    dragging && "dragging",
    narrow && "narrow",
  ];
  return (
    <section
      ref={box}
      className={classes.filter(Boolean).join(" ")}
      role="dialog"
      aria-label="Docs"
      tabIndex={-1}
      // its own keys (Tab under a dialog), and a press on it is none of what is open under it
      data-own-keys
      data-beside
      inert={!state.open}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
    >
      {!bar && (
        // biome-ignore lint/a11y/noStaticElementInteractions: the head moves the window, by pointer or arrow keys
        <div
          className="pb-docs-head"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move the window from here
          tabIndex={narrow ? undefined : 0}
          title={narrow ? undefined : "Drag or use the arrow keys to move"}
          onPointerDown={(e) => press(e)}
          onKeyDown={(e) => arrows(e)}
          {...dragged}
        >
          <DialogHead title="Docs" closeLabel="Close the docs (Esc)" onClose={docs.hide} />
        </div>
      )}
      {file ? (
        <iframe
          ref={frame}
          className="pb-docs-frame"
          title={guide ? `Docs: ${guide}` : "Docs"}
          data-docs-window=""
          onLoad={loaded}
        />
      ) : (
        <div className="pb-docs-wait">
          {file === undefined ? (
            <Spinner size={24} label="reading the docs" />
          ) : (
            <p role="alert">
              Couldn't read the docs at <code>{docs.base}</code>
            </p>
          )}
        </div>
      )}
      {!narrow &&
        EDGES.map((edge) =>
          edge === "se" ? (
            <button
              key={edge}
              type="button"
              className="pb-docs-edge se"
              aria-label="Resize the docs: arrow keys"
              onPointerDown={(e) => press(e, edge)}
              onKeyDown={(e) => arrows(e, edge)}
              {...dragged}
            />
          ) : (
            <span
              key={edge}
              aria-hidden="true"
              className={`pb-docs-edge ${edge}`}
              onPointerDown={(e) => press(e, edge)}
              {...dragged}
            />
          ),
        )}
    </section>
  );
}
