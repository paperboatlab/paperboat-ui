// A dialog, only for something that needs a word first (results and errors go to the console):
// on a scrim, a title in the display face, the question in words, the actions with the safe choice
// last. In a window too low for it the head and the actions stay, and what is between them scrolls. Esc and a press outside are the safe choice; `wait` keeps it open until one is chosen. It is modal: Tab stays inside
// the topmost one, and the app's shortcuts and the browser's reload are off while it is open. `full` is
// the same dialog over the window under its bar (as the screenshot's window sits; the window keys stay clear), for work
// that needs the room (the image editor over a note):
// its head on top, its body taking the rest. `foot` is a muted line at the keys' left.
import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";
import { scrollBody, useDialogBody } from "./dialogBody.ts";
import { useDismiss, useFocusReturn } from "./dismiss.tsx";
import { useGivesWay } from "./giveWay.ts";
import { useModal } from "./modal.ts";
import { useHelpId } from "../help/HelpScope.tsx";
import { RemoveKey } from "../controls/Key.tsx";

/** What stands between a Dialog and its close: asks what it must, and calls `close` if it may. */
type Guard = (close: () => void) => void;
const CloseGuard = createContext<((guard: Guard) => () => void) | null>(null);

/** Has the Dialog around the caller close through `guard`: its ×, Esc and a press outside. For work inside it that
 *  would be lost (the picture editor), so the app that opened the Dialog does nothing. */
export function useCloseGuard(guard: Guard) {
  const register = useContext(CloseGuard);
  const latest = useRef(guard);
  latest.current = guard;
  useEffect(() => register?.((close) => latest.current(close)), [register]);
}

/** The head of a Dialog, and of the file preview's window (FilePreview.tsx): what it is about, the title, short facts,
 *  what the title needs said beside it (`children`), and at the far end `aside` and the ×. */
export function DialogHead({
  icon,
  title,
  tags = [],
  children,
  aside,
  closeLabel = "Close",
  onClose,
}: {
  icon?: ReactNode;
  title: string;
  tags?: (string | false | undefined | null)[];
  children?: ReactNode;
  aside?: ReactNode;
  closeLabel?: string;
  /** Without it, no ×. */
  onClose?: () => void;
}) {
  return (
    <header className="dialog-head">
      {icon}
      <h2 dir="auto">{title}</h2>
      {tags
        .filter((t): t is string => !!t)
        .map((t) => (
          <span key={t} className="tag">
            {t}
          </span>
        ))}
      {children}
      <span className="grow" />
      {aside}
      {onClose && <RemoveKey label={closeLabel} onClick={onClose} />}
    </header>
  );
}

export function Dialog({
  help,
  title,
  tags = [],
  wide,
  full,
  icon,
  aside,
  wait,
  focus,
  className = "",
  onClose,
  actions,
  foot,
  children,
}: {
  title: string;
  /** Its help id (F1 opens its page in the docs); else the one a HelpScope around it gives. */
  help?: string;
  /** Short facts beside the title: a version, a backend. */
  tags?: (string | false | undefined | null)[];
  wide?: boolean;
  /** Over the window under its bar: its body, one child (an editor), takes the room under the head. */
  full?: boolean;
  /** Before the title: what it is about (a file's glyph). */
  icon?: ReactNode;
  /** A note at the head's right, before ×: what Save will do. */
  aside?: ReactNode;
  /** Sizes it for one use (help-window, a value editor). */
  className?: string;
  /** Must be answered: no ×, no outside press. Esc still takes the safe choice. */
  wait?: boolean;
  /** The field that gets the focus first (a CSS selector inside the dialog: `input[name=file]`); else the first button. */
  focus?: string;
  onClose: () => void;
  /** The keys, the safe one last. */
  actions?: ReactNode;
  /** A muted line beside the keys, at the left: what the keys will do ("paperboat package make · copies the files"). */
  foot?: ReactNode;
  children?: ReactNode;
}) {
  const scrim = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const scoped = useHelpId(); // always called: a hook can't hide behind `help ??`
  const id = help ?? scoped;
  const guard = useRef<Guard | null>(null);
  const register = useCallback((g: Guard) => {
    guard.current = g;
    return () => {
      if (guard.current === g) guard.current = null;
    };
  }, []);
  const close = () => (guard.current ? guard.current(onClose) : onClose());
  useDismiss(box, close, { outside: !wait });
  useFocusReturn(box, focus);
  useModal(scrim);
  useGivesWay(box);
  useDialogBody(body);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: not a control: a press beside the window doesn't take its focus
    <div
      ref={scrim}
      className={`dialog-scrim${full ? " full" : ""}`}
      data-own-keys
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <div
        ref={box}
        tabIndex={-1} // a press on its own text focuses it, not the page: Tab still starts inside
        className={`dialog${wide ? " wide" : ""}${full ? " full" : ""}${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-help={id}
        onKeyDown={(e) => scrollBody(e, body.current)}
      >
        <DialogHead
          icon={icon}
          title={title}
          tags={tags}
          aside={aside && <small className="dialog-aside">{aside}</small>}
          onClose={wait ? undefined : close}
        />
        <div ref={body} className="dialog-body">
          <CloseGuard.Provider value={register}>{children}</CloseGuard.Provider>
        </div>
        {(actions || foot) && (
          <div className="dialog-actions">
            {foot && <span className="dialog-foot">{foot}</span>}
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
