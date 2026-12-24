// A panel: a card with a head (its name, a short count, and for a panel that can hide its hide key at the
// right end: a bar and a chevron toward the edge it goes to). Hidden, a left or right panel becomes a slim
// bar of itself in the same place, 38 px wide, the whole bar the show target; a bottom panel keeps its head
// (its readout stays) and the key flips to point up. Hide is not close: never ×. (The Julix mockup.) Folded for want
// of room (usePanelFit) and opened again, a side panel can cover the main view (`overlay`): its slim bar keeps its
// place, the card lies over the work beside it, and a click in the main view, Esc or Tab out into it folds it again
// (`onFold`); its hide key hides it (`onHidden(true)`). Opened from its slim bar it takes the focus, and gives it back.
// Its card stays inside the window and leaves OVER_KEEP px of the main view showing, so there is always somewhere to
// click it away; Esc folds it before a canvas's keys see it (useCanvasHotkeys), from the card or the main view.
// A side panel is sized by dragging its inner edge when the app gives `onWidth` (it keeps the width; `usePanelWidth` does):
// long file names can then be read. Arrow keys move the edge with the focus (Shift: further), Home and End go to the
// limits, a double click puts `defaultWidth` back.
// A panel whose content follows the app (a tab of the main view) is given `contents` and says which `content` is on. All
// stay mounted, each with its own body and head extras, so scroll, what is typed, what is folded and a run's plots are
// kept; the ones off are inert and not drawn (panelShown.ts). The width and whether the panel is open are the panel's.
// The focus in a content that goes off goes to the panel.
// A bottom panel given a `foot` draws its head as a strip at the foot of its card, under the body: the head's start at the
// left end, `foot` (a Notch) between, the hide key at the right end, the same strip when hidden. The strip comes first in
// the DOM, so Tab goes its start, the foot, the hide key, then the body; hiding the panel leaves the focus in the foot.
// A Notch there avoids `.pb-foot-start` and `.pb-foot-end`.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKey,
  type PointerEvent as ReactPointer,
  type ReactElement,
  type ReactNode,
} from "react";
import { Icon } from "../icons/Icon.tsx";
import { readStored, writeStored } from "../settings/storage.ts";
import { useWindowWidth } from "./panelFit.ts";
import { keySize, resolveSize, type SplitLimits } from "./splitModel.ts";
import { PanelShown } from "./panelShown.ts";
import { pageZoom } from "../theme/scale.ts";
import type { IconName } from "../icons/iconSet.ts";

/** What a panel holds: its name and, for the head and the slim bar, what goes with it. */
type Holds = {
  name: string;
  /** Shown on the slim bar (left, right). */
  icon?: IconName;
  count?: ReactNode;
  /** More in the head, before the count. */
  head?: ReactNode;
  /** Keys at the head's right end, before the hide key (the count then follows the name). */
  tools?: ReactNode;
  /** The body a flex column that holds its children to its height: a Files tree (flex: 1) then fills what a foot leaves and
   *  scrolls itself. Default: a block that scrolls as a whole. */
  fill?: boolean;
  children?: ReactNode;
};

/** One of the contents a panel can hold (Panel `contents`); `children` is its body. */
export type PanelContent = Holds & {
  id: string;
  /** Its help id, while it is on. */
  help?: string;
};

/** The panel itself, whatever it holds. */
type Frame = {
  /** Its help id: F1 with the focus in it opens its page in the docs (helpModel.ts helpIdAt). */
  help?: string;
  /** The app's one main panel, the one a morph grows from and lands in (MorphView.tsx; `data-focus` on any element does the same). */
  focus?: boolean;
  /** false: the view already says the name (the rail names the page), so the head opens on its count;
   *  the name still labels the panel and its slim bar. REBRAND "A name once". */
  showName?: boolean;
  /** A panel that can hide toward its edge. */
  side?: "left" | "right" | "bottom";
  /** A bottom panel's strip at its foot instead of a head at its top, this standing in the strip's middle: a Notch in
   *  the bay's edge (which `avoid`s `.pb-foot-start` and `.pb-foot-end`), or false for now. */
  foot?: ReactNode;
  hidden?: boolean;
  /** A hidden left or right panel shown over the main view (usePanelFit's `overlay`): onHidden(true) folds it again. */
  overlay?: boolean;
  /** The overlay put away (Esc, a click in the main view, the focus leaving into it): usePanelFit's `fold`, back to
   *  how the user had the panel. Left out, onHidden(true). */
  onFold?: () => void;
  onHidden?: (hidden: boolean) => void;
  width?: number;
  /** A left or right panel's width changed by dragging its inner edge (or the arrow keys on it): the app keeps it and
   *  passes it back as `width`. Without it the edge is not a handle. Hidden, the panel has none. */
  onWidth?: (width: number) => void;
  /** The narrowest and the widest a drag makes it (page pixels). */
  minWidth?: number;
  maxWidth?: number;
  /** What a double click on the edge puts back. */
  defaultWidth?: number;
  /** The room the main view keeps: the panel never grows past the window's width less this. */
  mainMin?: number;
  /** The widest the row has room for beside the other panels (usePanelFit's, spread with `panel(id)`): a drag, an arrow
   *  key or a double click on the edge stops there, so it folds none of them. It only ever narrows `maxWidth`. */
  roomWidth?: number;
  className?: string;
};

// A panel holds one thing, given as its own props, or several of which `content` (an id) shows. The one-thing form is
// last: it is what `ComponentProps<typeof Panel>` reads, for an app that wraps the panel.
export function Panel(props: Frame & { contents: readonly PanelContent[]; content: string }): ReactElement;
export function Panel(props: Frame & Holds): ReactElement;
export function Panel({
  help,
  name: ownName,
  showName = true,
  count: ownCount,
  side,
  foot,
  hidden = false,
  overlay = false,
  onFold,
  onHidden,
  width = 250,
  onWidth,
  minWidth = WIDTH_RANGE.minWidth,
  maxWidth = WIDTH_RANGE.maxWidth,
  defaultWidth = 250,
  mainMin = WIDTH_RANGE.mainMin,
  roomWidth,
  icon: ownIcon,
  head,
  tools,
  focus,
  className = "",
  fill = false,
  contents,
  content,
  children,
}: Frame & Partial<Holds> & { contents?: readonly PanelContent[]; content?: string }) {
  // the content that is on (an id of none of them: the first), whose name, icon and count the panel then carries
  const on = contents && (contents.find((c) => c.id === content) ?? contents[0]);
  const name = on ? on.name : (ownName ?? "");
  const count = on ? on.count : ownCount;
  const icon = on ? on.icon : ownIcon;
  const box = useRef<HTMLElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const over = overlay && hidden && (side === "left" || side === "right");
  const [resizing, setResizing] = useState(false);
  const drag = useRef<{ at: number; width: number } | null>(null);
  const windowWidth = useWindowWidth();
  // a width kept from a wide window is held to the limits of this one too, not only while it is dragged; the kept
  // width stays, so a wide window gets it back. Docked, it leaves the main view its minimum; lying over the main view
  // (a panel folded for want of room, opened again) it takes the width it has, the window's room less what the card
  // leaves of the view (`--over-room`) being its only limit
  const shown = onWidth ? clampWidth(width, { minWidth, maxWidth, mainMin: over ? 0 : mainMin }, windowWidth) : width;
  // how far a drag goes: the panel's own most, or less where the row has no more room; never narrower than it is
  const most = Math.min(maxWidth, Math.max(shown, roomWidth ?? maxWidth));
  const limits = (): SplitLimits => panelLimits({ minWidth, maxWidth: most, mainMin }, window.innerWidth / pageZoom());
  const grows = side === "right" ? "ArrowLeft" : "ArrowRight";
  const apply = (wanted: number) => {
    const w = resolveSize(wanted, limits(), false).size;
    if (w !== shown) onWidth?.(w);
  };
  const handle = side && side !== "bottom" && onWidth && !hidden && (
    // biome-ignore lint/a11y/useSemanticElements: a draggable separator, as the Split's
    <div
      className="panel-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label={`${name} width`}
      aria-valuenow={shown}
      aria-valuemin={minWidth}
      aria-valuemax={most}
      tabIndex={0}
      title={`${name} width: drag, or double-click for the default`}
      onPointerDown={(e: ReactPointer<HTMLDivElement>) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { at: e.clientX, width: shown };
        setResizing(true);
      }}
      onPointerMove={(e: ReactPointer<HTMLDivElement>) => {
        if (!drag.current) return;
        const d = (e.clientX - drag.current.at) / pageZoom(); // screen pixels to the page's
        apply(drag.current.width + (side === "left" ? d : -d));
      }}
      onPointerUp={() => {
        drag.current = null;
        setResizing(false);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setResizing(false);
      }}
      onDoubleClick={() => apply(defaultWidth)}
      onKeyDown={(e: ReactKey<HTMLDivElement>) => {
        const next = keySize(e.key, e.shiftKey, shown, limits(), grows);
        if (next === undefined) return;
        e.preventDefault();
        apply(next);
      }}
    />
  );
  const latest = useRef({ onHidden, onFold });
  latest.current = { onHidden, onFold };
  const fold = () => (latest.current.onFold ? latest.current.onFold() : latest.current.onHidden?.(true));
  // a click in the main view (the bay, the app's main panel) folds the overlay; one in a menu, a dialog or the bar doesn't
  useEffect(() => {
    if (!over) return;
    const inMain = (t: EventTarget | null) => inMainView(t, box.current);
    const down = (e: PointerEvent) => {
      if (inMain(e.target)) fold();
    };
    document.addEventListener("pointerdown", down, true);
    // Esc in the card, or in the main view (opened by a key there, the focus stayed), unless something took it first
    // (a menu, the editor's completions); a canvas's keys leave it to the overlay (canvasHotkeys.ts)
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as Element | null;
      if (!(!t || t === document.body || box.current?.contains(t) || inMain(t))) return;
      e.preventDefault();
      fold();
    };
    document.addEventListener("keydown", key);
    // the card's room: inside the window, and short of the main view's far edge by OVER_KEEP
    const fitCard = () => {
      const el = box.current;
      if (!el) return;
      const z = pageZoom(),
        vw = window.innerWidth / z;
      const css = getComputedStyle(el),
        gutter = parseFloat(css.getPropertyValue("--gutter")) || 14;
      const r = el.getBoundingClientRect(),
        right = side === "right";
      // the card's edge at its slim bar: 1 px past the panel's padding box (ui.css `right: -1px`, `left: -1px`)
      const anchor = right
        ? r.right / z - parseFloat(css.borderRightWidth) + 1
        : r.left / z + parseFloat(css.borderLeftWidth) - 1;
      const main = mainViewOf(el)?.getBoundingClientRect();
      let room = right ? anchor - gutter : vw - gutter - anchor;
      if (main && main.width > 0)
        room = Math.min(room, right ? anchor - (main.left / z + OVER_KEEP) : main.right / z - OVER_KEEP - anchor);
      el.style.setProperty("--over-room", `${Math.max(OVER_MIN, Math.floor(room)) - 2}px`); // its 1 px edges
    };
    fitCard();
    window.addEventListener("resize", fitCard);
    // its slim bar, clicked, hides under the card: the focus goes into the card (Esc there folds it again); opened from
    // anywhere else (a key in the editor, a run showing its figure) the focus stays where the user is
    const before = document.activeElement as HTMLElement | null;
    if (!before || before === document.body || box.current?.querySelector(".panel-slim") === before)
      inner.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", fitCard);
      box.current?.style.removeProperty("--over-room");
      // folded (or hidden) with the focus inside, now inert: back to where it was, else to the slim bar
      const now = document.activeElement;
      if (!inner.current?.inert || !(now === document.body || !now || box.current?.contains(now))) return;
      const back =
        before &&
        before !== document.body &&
        before.isConnected &&
        !box.current?.contains(before) &&
        !before.closest("[inert]")
          ? before
          : box.current?.querySelector<HTMLElement>(".panel-slim");
      back?.focus({ preventScroll: true });
    };
  }, [over]);
  // a docked panel, at a side or the bottom, that hides (its key, the app's Ctrl B, focus mode) with the focus inside it
  // goes inert, and the focus would drop to the page's body, where the arrows and Enter do nothing (malachite#255,
  // julix#153): it goes to the main view, and comes back to where it was when the panel is shown again
  const held = useRef<HTMLElement | null>(null); // what had the focus in the panel
  const pressed = useRef(false); // the panel's own hide key was pressed: a bottom panel's head keeps the focus on it
  const moved = useRef<HTMLElement | null>(null); // where it went when the panel hid
  const wasHidden = useRef(hidden);
  // what the focus leaves as the panel hides: all of it, its slim bar being the show key; a bottom panel's head too
  // (paperboat-ui#442), except after its own hide key, which stays to show it again. A foot's part is not the panel's: the
  // focus stays in it
  const footed = side === "bottom" && foot !== undefined;
  const footPart = useRef<HTMLSpanElement>(null);
  const goes = (n: Node | null) => !!n && !!box.current?.contains(n) && !footPart.current?.contains(n);
  useEffect(() => {
    const was = wasHidden.current;
    wasHidden.current = hidden;
    if (hidden === was) return;
    const own = pressed.current;
    pressed.current = false;
    if (over || !box.current || !side) return;
    const now = document.activeElement,
      at = held.current;
    if (hidden) {
      const inBody = [...box.current.querySelectorAll(":scope > .panel-body")].some((b) => b.contains(at));
      if (own && side === "bottom" && now === at && !inBody) return;
      // (an inert panel's focus is dropped at the browser's next focus fix-up: it may still be on the panel's key here)
      if (!at?.isConnected || !(!now || now === document.body || goes(now))) return;
      const main = mainViewOf(box.current);
      const target = main && focusTarget(main);
      if (!target) return;
      moved.current = target;
      target.focus({ preventScroll: true });
      held.current = at; // moving the focus out blurred the panel's key: that is not the user's doing
    } else {
      const to = moved.current;
      moved.current = null;
      if (to && at?.isConnected && (!now || now === document.body || now === to)) at.focus({ preventScroll: true });
    }
  }, [hidden, over, side]);
  // a body that is off is not laid out, and its own scroll would be clamped to the top (what scrolls inside it keeps
  // its place): the place is read as it goes off, before the DOM changes, and put back when it comes on again
  const bodyOf = (id: string) =>
    (inner.current ?? box.current)?.querySelector<HTMLElement>(
      `:scope > .panel-body[data-pb-content="${CSS.escape(id)}"]`,
    );
  const last = useRef(on?.id);
  const places = useRef(new Map<string, ScrollToOptions>());
  if (on && last.current !== undefined && last.current !== on.id) {
    const going = bodyOf(last.current);
    if (going && !going.inert) places.current.set(last.current, { top: going.scrollTop, left: going.scrollLeft });
  }
  useLayoutEffect(() => {
    if (!on || last.current === on.id) return;
    last.current = on.id;
    const place = places.current.get(on.id);
    if (place) bodyOf(on.id)?.scrollTo(place);
  });
  // the focus in a content that goes off (or goes) would drop to the page's body: it goes to the panel. Read while
  // rendering, before the DOM changes under it
  const had = on && typeof document !== "undefined" ? contentOf(document.activeElement, box.current) : null;
  useLayoutEffect(() => {
    if (had === null || had === on?.id) return;
    const to = inner.current ?? box.current;
    if (!to) return;
    // focusable only once it has to be: a press on a blank spot of the panel takes no focus
    if (!to.hasAttribute("tabindex")) to.tabIndex = -1;
    to.dataset.pbHeld = "";
    to.focus({ preventScroll: true });
  });
  const named = showName && <b>{name}</b>;
  const extras = contents ? (
    contents.map((c) => (
      <span key={c.id} className="pb-panel-head" data-pb-content={c.id} hidden={c !== on}>
        <PanelShown shown={c === on}>{headOf(c.head, c.count, c.tools)}</PanelShown>
      </span>
    ))
  ) : (
    <>{headOf(head, count, tools)}</>
  );
  const hideKey = side && onHidden && (
    <button
      type="button"
      className="hide-key"
      aria-label={`${hidden && !over ? "Show" : "Hide"} ${name}`}
      title={`${hidden && !over ? "Show" : "Hide"} ${name}`}
      onClick={() => {
        pressed.current = true;
        onHidden(over ? true : !hidden);
      }}
      onBlur={() => {
        pressed.current = false;
      }}
    >
      <Icon name={`hide-${side}`} />
    </button>
  );
  const body = (
    <>
      {footed ? (
        <div className="pb-foot-strip">
          <span className="pb-foot-start">
            {named}
            {extras}
          </span>
          <span ref={footPart} className="pb-foot-mid">
            {foot}
          </span>
          <span className="pb-foot-end">{hideKey}</span>
        </div>
      ) : (
        <div className="panel-head">
          {named}
          {extras}
          {hideKey}
        </div>
      )}
      {contents ? (
        contents.map((c) => (
          <div
            key={c.id}
            className={`panel-body${c.fill ? " fill" : ""}${c === on ? "" : " pb-content-off"}`}
            data-pb-content={c.id}
            inert={c !== on || undefined}
          >
            <PanelShown shown={c === on}>{c.children}</PanelShown>
          </div>
        ))
      ) : (
        <div className={fill ? "panel-body fill" : "panel-body"}>{children}</div>
      )}
    </>
  );
  if (!side)
    return (
      <section
        ref={box}
        className={`panel${className ? ` ${className}` : ""}`}
        aria-label={name}
        data-help={on?.help ?? help}
        data-focus={focus || undefined}
      >
        {body}
      </section>
    );
  if (side === "bottom")
    return (
      <section
        ref={box}
        className={`panel bottom${footed ? " pb-foot" : ""}${hidden ? " hidden" : ""}${className ? ` ${className}` : ""}`}
        aria-label={name}
        data-help={on?.help ?? help}
        data-focus={focus || undefined}
        onFocusCapture={(e) => {
          if (goes(e.target as Node)) held.current = e.target as HTMLElement;
        }}
        onBlur={(e) => {
          if (e.relatedTarget && !box.current?.contains(e.relatedTarget as Node)) held.current = null;
        }}
      >
        {body}
      </section>
    );
  return (
    <section
      ref={box}
      className={`panel side${onWidth && !hidden ? " resizable" : ""}${hidden ? " hidden" : ""}${over ? " overlay" : ""}${resizing ? " resizing" : ""}${className ? ` ${className}` : ""}`}
      style={{ width: shown }}
      aria-label={name}
      data-help={on?.help ?? help}
      data-focus={focus || undefined}
      data-side={side}
      onFocusCapture={(e) => {
        if (inner.current?.contains(e.target as Node)) held.current = e.target as HTMLElement;
      }}
      onBlur={(e) => {
        // the focus went somewhere else of its own accord: it is not the panel's to take back
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget as Node)) held.current = null;
        if (over && inMainView(e.relatedTarget, box.current)) fold();
      }}
    >
      <div
        ref={inner}
        className="panel-inner"
        style={{ width: shown - 2 }}
        tabIndex={over ? -1 : undefined}
        inert={(hidden && !over) || undefined}
      >
        {body}
      </div>
      {handle}
      <button
        type="button"
        className="panel-slim"
        aria-label={`Show ${name}`}
        title={`Show ${name}`}
        tabIndex={hidden && !over ? 0 : -1}
        onClick={() => onHidden?.(false)}
      >
        <Icon name={side === "left" ? "show-left" : "show-right"} />
        {icon && <Icon name={icon} />}
        <span className="name">{name}</span>
        {count !== undefined && <span className="count">{count}</span>}
      </button>
    </section>
  );
}

const headOf = (head: ReactNode, count: ReactNode, tools: ReactNode) => (
  <>
    {head}
    {count !== undefined && <small>{count}</small>}
    {tools && <span className="tools">{tools}</span>}
  </>
);

/** The id of `box`'s content that holds `el`, if one does (a panel inside a content has contents of its own). */
function contentOf(el: Element | null, box: HTMLElement | null) {
  for (let c = el?.closest("[data-pb-content]"); c; c = c.parentElement?.closest("[data-pb-content]"))
    if (c.closest(".panel") === box) return c.getAttribute("data-pb-content");
  return null;
}

type WidthRange = { minWidth: number; maxWidth: number; mainMin: number };
const WIDTH_RANGE: WidthRange = { minWidth: 200, maxWidth: 640, mainMin: 320 };
const panelLimits = ({ minWidth, maxWidth, mainMin }: WidthRange, windowWidth: number): SplitLimits => ({
  min: minWidth,
  max: maxWidth,
  otherMin: mainMin,
  total: Math.min(maxWidth + mainMin, windowWidth),
});
/** A panel's width held between its limits in a window `windowWidth` wide (the window less the main view's minimum, at most). */
export const clampWidth = (width: number, range: WidthRange, windowWidth: number) =>
  resolveSize(width, panelLimits(range, windowWidth), false).size;

/** How much of the main view an overlay leaves showing (a place to click it away), and the narrowest it gets. */
export const OVER_KEEP = 48;
const OVER_MIN = 160;

/** The main view an overlay lies over: what the app marks `data-main` (where it isn't its main panel: Simplicial's
 *  Board in Lookout, its drawers beside it in the bay), else the app's main panel (`data-focus`), else the bay. */
const mainViewOf = (el: Element) => {
  const shown = (e: Element) => !el.contains(e) && (e as HTMLElement).offsetParent !== null;
  for (const sel of ["[data-main]", "[data-focus]", ".bay"]) {
    const e = [...document.querySelectorAll(sel)].find(shown);
    if (e) return e;
  }
  return null;
};

/** What takes the focus in the main view when a panel hides: the note's own editing surface, else the view itself (made
 *  focusable, not in the tab order). Never one of its keys: the first is often a tab's ×, which an Enter would press. */
function focusTarget(main: Element): HTMLElement {
  const shown = (e: Element) => (e as HTMLElement).offsetParent !== null && !e.closest("[inert]");
  const found = [
    ...main.querySelectorAll<HTMLElement>('[contenteditable=""], [contenteditable="true"], textarea'),
  ].find(shown);
  if (found) return found;
  const view = main as HTMLElement;
  if (!view.hasAttribute("tabindex")) {
    view.setAttribute("tabindex", "-1");
    view.dataset.pbHeld = ""; // no ring round the whole view (ui.css)
  }
  return view;
}

/** Whether an element is in the main view the overlay covers (the bay, the app's main panel), not in the panel itself. */
const inMainView = (t: EventTarget | null, box: HTMLElement | null) =>
  t instanceof Element && !box?.contains(t) && !!t.closest(".bay, [data-focus]");

/** A side panel's width, kept in the browser under `key` (`paperboat.width:<key>`): `[width, setWidth]` for Panel's
 *  `width` and `onWidth`, and for the app's `usePanelFit` widths. The width is held to the limits (`range`, Panel's
 *  `minWidth` and `maxWidth`; the defaults are Panel's) of the window it is read in, so a width kept from a wide window
 *  is never wider than a narrow one; what is kept stays as it was, and comes back when the window widens. Room for the
 *  main view (`mainMin`) is the Panel's to hold while it is docked, and the fit's: a panel there is no room for folds
 *  to its slim bar, and opened again lies over the main view at the width it has. A stored width that isn't a sensible
 *  number is ignored. */
export function usePanelWidth(
  key: string,
  initial: number,
  range: Partial<WidthRange> = {},
): [number, (width: number) => void] {
  const stored = `paperboat.width:${key}`;
  const [kept, set] = useState(
    () => readStored(stored, (v): v is number => typeof v === "number" && v >= 100 && v <= 4000) ?? initial,
  );
  const windowWidth = useWindowWidth();
  return [
    clampWidth(kept, { ...WIDTH_RANGE, ...range, mainMin: 0 }, windowWidth),
    (w) => {
      set(w);
      writeStored(stored, w);
    },
  ];
}
