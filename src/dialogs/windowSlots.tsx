// The slots of a finder, a sheet and a workbench, laid out as the apps are: a list on the frame at the left, the work
// as cards in a bay, and at the right what is a property of what is picked. A Dialog that holds any of them, from
// whichever component of its own, is drawn as that frame with its keys in its bar (ui.css `.dialog.frame`); the app lays
// nothing out. The parts are the kit's own: .frame, .bay and Panel.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Panel } from "../layout/Panel.tsx";

const LIST = 206;
const SIDE = 180;

type Slots = {
  note?: ReactNode;
  listed: boolean;
  framed: boolean;
  sheet: boolean;
  keys: HTMLElement | null;
  add: (list: boolean) => () => void;
};
const SlotsContext = createContext<Slots | null>(null);
export const SlotsProvider = SlotsContext.Provider;

/** For a Dialog: what it gives the slots inside it, and whether it holds any. `note` is its one sentence; a `sheet` is
 *  one card already; `keys` is where its bar takes keys from what it holds. */
export function useSlots(note: ReactNode, sheet = false, keys: HTMLElement | null = null) {
  const [held, setHeld] = useState({ all: 0, lists: 0 });
  const add = useCallback((list: boolean) => {
    const by = (n: number) => setHeld((h) => ({ all: h.all + n, lists: h.lists + (list ? n : 0) }));
    by(1);
    return () => by(-1);
  }, []);
  const framed = held.all > 0,
    listed = held.lists > 0;
  const slots = useMemo(() => ({ note, framed, listed, sheet, keys, add }), [note, framed, listed, sheet, keys, add]);
  return { framed, slots };
}

/** True once the Dialog around is laid out on its slots: what measures itself asks again then, which is still before
 *  the first paint. */
export const useDialogFramed = () => useContext(SlotsContext)?.framed ?? false;

/** Where the keys of what a Dialog holds go: its bar, before the window's own keys (a portal). Null outside a Dialog,
 *  and in a question or a form, whose keys stand at the foot. */
export const useDialogKeys = () => useContext(SlotsContext)?.keys ?? null;

/** Counts the caller in as a slot of the Dialog around it, before the first paint. */
function useSlot(list = false) {
  const slots = useContext(SlotsContext);
  const add = slots?.add;
  useLayoutEffect(() => add?.(list), [add, list]);
  return slots;
}

/** The list on the window's frame, like the apps' Files: its name and count at its head, a search that stays over it,
 *  rows that scroll, and the window's one sentence at its foot. */
export function DialogList({
  name,
  showName,
  count,
  tools,
  find,
  width = LIST,
  children,
}: {
  name: string;
  /** false: the window's title says it already; the name still labels the list. */
  showName?: boolean;
  count?: ReactNode;
  tools?: ReactNode;
  /** The search, over the rows. */
  find?: ReactNode;
  /** A list of titles that need the room asks for more. */
  width?: number;
  children?: ReactNode;
}) {
  const note = useSlot(true)?.note;
  return (
    <Panel
      side="left"
      name={name}
      showName={showName}
      count={count}
      tools={tools}
      width={width}
      fill
      className="pb-win-list"
    >
      {find}
      <div className="pb-win-scroll">{children}</div>
      {note && <p className="pb-win-note">{note}</p>}
    </Panel>
  );
}

/** The bay: what is in it are cards (`<Panel name head tools>`). A window with no list has its sentence here. In a
 *  sheet, which is one card already, it is what it holds. */
export function DialogWork({ children }: { children?: ReactNode }) {
  const slots = useSlot();
  if (slots?.sheet) return children;
  return (
    <div className="bay pb-win-work">
      {children}
      {slots?.note && !slots.listed && <p className="pb-win-note">{slots.note}</p>}
    </div>
  );
}

/** What is a property of what is picked, on the frame at the right, like the apps' Variables. */
export function DialogSide({
  name,
  count,
  tools,
  width = SIDE,
  children,
}: {
  name: string;
  count?: ReactNode;
  tools?: ReactNode;
  width?: number;
  children?: ReactNode;
}) {
  useSlot();
  return (
    <Panel side="right" name={name} count={count} tools={tools} width={width} className="pb-win-side">
      {children}
    </Panel>
  );
}

/** A finder opens as high as what is in it and keeps that height once it is used, so that it doesn't jump as somebody
 *  searches or picks. Not while something in it is still being read. */
export function useHeldHeight(box: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const el = box.current;
    if (!on || !el) return;
    const hold = () => {
      if (!el.style.height && !el.querySelector('[aria-busy="true"], .spinner'))
        el.style.height = `${el.offsetHeight}px`;
    };
    el.addEventListener("pointerdown", hold, true);
    el.addEventListener("keydown", hold, true);
    return () => {
      el.removeEventListener("pointerdown", hold, true);
      el.removeEventListener("keydown", hold, true);
      el.style.height = "";
    };
  }, [box, on]);
}
