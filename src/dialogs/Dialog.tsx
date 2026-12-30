// A dialog, only for something that needs a word first (results and errors go to the console):
// on a scrim, a title in the display face, what it holds, and its keys at the foot, the quiet one at the left and the one
// that goes on at the right. Its `type` says what it is for, and that alone sets its size (ui.css): no window sets a
// width, a height or a scroll of its own. In a window too low for it the head and the keys stay, and what is between them
// scrolls. Esc and a press outside are the safe choice; `wait` keeps it open until one is chosen. It is modal: Tab stays
// inside the topmost one, and the app's shortcuts and the browser's reload are off while it is open. `foot` is a muted
// line at the keys' left. A window that stands beside the app, moved and sized by the person, is a FloatingWindow.
// A sheet, and a finder or a workbench that holds slots (windowSlots.tsx: a list, the work, a side), is drawn as the apps
// are: the window is their frame, its keys stand in its bar before the ×, and `foot` is a sentence under the list. A sheet
// is one card, which holds all it has.
import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode, useState } from "react";
import { scrollBody, useDialogBody } from "./dialogBody.ts";
import { useDismiss, useFocusReturn } from "./dismiss.tsx";
import { useGivesWay } from "./giveWay.ts";
import { useModal } from "./modal.ts";
import { SlotsProvider, useHeldHeight, useSlots, useStillTop } from "./windowSlots.tsx";
import { useHelpId } from "../help/HelpScope.tsx";
import { RemoveKey } from "../controls/Key.tsx";
import { Panel } from "../layout/Panel.tsx";

/** What a window is for. A question decides something in a sentence or two; a form is filled in and ends with one key; a
 *  sheet holds one thing to set or to read, in groups; a finder is looked through, a list and what is picked beside it;
 *  a workbench is work on one thing with tools of its own, over the app's window under its bar (its body's one child
 *  takes the room). */
export type DialogType = "question" | "form" | "sheet" | "finder" | "workbench";

/** A question's focus is on the key that goes on, so that Enter answers it (dismiss.tsx's: the primary, never a red
 *  one). One whose answer loses something for good makes that key red, or puts the focus on its safe key itself. For
 *  every question to open on its safe key instead, name it here: ".dialog-actions button:not(:disabled, .danger)". */
const QUESTION_FIRST: string | undefined = undefined;

/** Where the focus goes first: a form's first field, a question's as above. Else the key that goes on (dismiss.tsx). */
const FIRST: Partial<Record<DialogType, string | undefined>> = {
  question: QUESTION_FIRST,
  form: ".dialog-body :is(input:not([type=hidden], [type=checkbox], [type=radio]), textarea):not(:disabled)",
};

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
  keys,
  closeLabel = "Close",
  onClose,
}: {
  icon?: ReactNode;
  title: string;
  tags?: (string | false | undefined | null)[];
  children?: ReactNode;
  aside?: ReactNode;
  /** A framed window's keys, right before the ×. */
  keys?: ReactNode;
  closeLabel?: string;
  /** Without it, no ×. */
  onClose?: () => void;
}) {
  const name = <h2 dir="auto">{title}</h2>;
  const chips = tags
    .filter((t): t is string => !!t)
    .map((t) => (
      <span key={t} className="tag">
        {t}
      </span>
    ));
  return (
    <header className="dialog-head">
      {icon}
      {chips.length > 0 ? (
        <div className="dialog-titles">
          {name}
          {chips}
        </div>
      ) : (
        name
      )}
      {children}
      <span className="grow" />
      {aside}
      {keys}
      {onClose && <RemoveKey label={closeLabel} onClick={onClose} />}
    </header>
  );
}

export function Dialog({
  type,
  help,
  title,
  tags = [],
  icon,
  aside,
  wait,
  onTop,
  focus,
  className = "",
  onClose,
  actions,
  mainKey,
  quietKey,
  foot,
  children,
}: {
  type: DialogType;
  title: string;
  /** Its help id (F1 opens its page in the docs); else the one a HelpScope around it gives. */
  help?: string;
  /** Short facts beside the title: a version, a backend. */
  tags?: (string | false | undefined | null)[];
  /** Before the title: what it is about (a file's glyph). */
  icon?: ReactNode;
  /** A note at the head's right, before ×: what Save will do. */
  aside?: ReactNode;
  /** For the app's styles of what is in it; never its size. */
  className?: string;
  /** Must be answered: no ×, no outside press. Esc still takes the safe choice. */
  wait?: boolean;
  /** Stays over every other dialog, also one opened after it, with the keys: what comes from outside the app and waits
   *  for an answer (a hub's invitation). */
  onTop?: boolean;
  /** What gets the focus first (a CSS selector inside the dialog: `input[name=file]`); else what its type says (FIRST). */
  focus?: string;
  onClose: () => void;
  /** The keys: the quiet or safe one first, at the left, the one that goes on last. A question has at least one, and no ×:
   *  its keys are its answers. */
  actions?: ReactNode;
  /** A framed window's key that goes on (Save, Restore this version), in its bar. × and Esc are its Cancel. */
  mainKey?: ReactNode;
  /** A framed window's quiet key (Reset), in its bar before the main one. */
  quietKey?: ReactNode;
  /** A muted line beside the keys, at the left: what the keys will do ("paperboat package make · copies the files"). A
   *  framed window's stands under its list. */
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
  const sheet = type === "sheet";
  const barred = type !== "question" && type !== "form"; // its keys stand in its bar
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const inside = useSlots(foot, sheet, barred ? bar : null);
  const framed = sheet || (inside.framed && barred);
  // what scrolls: a sheet's card, else what is between the head and the keys
  const card = useRef<HTMLDivElement>(null);
  const scroller = sheet ? card : body;
  useDismiss(box, close, { outside: !wait });
  // where only a quiet key stands in the bar, Enter must not press it: the focus starts on the ×. The bar's keys are
  // there from the first paint, as the focus is given before the slots have told the window what it is
  useFocusReturn(box, focus ?? FIRST[type] ?? (quietKey && !mainKey ? ".dialog-head > .remove" : undefined));
  useModal(scrim);
  useGivesWay(box);
  useDialogBody(scroller);
  useHeldHeight(box, framed && type === "finder");
  useStillTop(scrim, box, type !== "workbench"); // a workbench fills the app's window
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: not a control: a press beside the window doesn't take its focus
    <div
      ref={scrim}
      className={`dialog-scrim${type === "workbench" ? " workbench" : ""}${onTop ? " on-top" : ""}`}
      data-own-keys
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <div
        ref={box}
        tabIndex={-1} // a press on its own text focuses it, not the page: Tab still starts inside
        className={`dialog ${type}${framed ? " frame" : ""}${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-help={id}
        onKeyDown={(e) => scrollBody(e, scroller.current)}
      >
        <DialogHead
          icon={icon}
          title={title}
          tags={tags}
          aside={aside && <small className="dialog-aside">{aside}</small>}
          keys={
            barred && (
              <>
                <span ref={setBar} className="dialog-keys" />
                {quietKey}
                {mainKey}
              </>
            )
          }
          onClose={wait || type === "question" ? undefined : close}
        />
        <div ref={body} className="dialog-body">
          <SlotsProvider value={inside.slots}>
            <CloseGuard.Provider value={register}>
              {sheet ? (
                <div className="bay pb-win-work">
                  <Panel name={title} showName={false} fill>
                    <div ref={card} className="pb-sheet">
                      {children}
                    </div>
                  </Panel>
                  {foot && <p className="pb-win-note">{foot}</p>}
                </div>
              ) : (
                children
              )}
            </CloseGuard.Provider>
          </SlotsProvider>
        </div>
        {(actions || (foot && !framed)) && (
          <div className="dialog-actions">
            {foot && !framed && <span className="dialog-foot">{foot}</span>}
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
