// A menu of actions where the user asked for one: a right-click at the pointer, or the ⋯ (ActionKey) that opens it.
// The kit draws the menu and runs the entries; the app says which entries there are: MenuEntry[] in, menu out, with
// nothing of an app's own meaning here. The menu floats on the --z-context layer (a menu at the pointer), held
// inside the window; Esc, a press outside it, or a scroll closes it, and the focus goes back to what opened it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Key } from "../controls/Key.tsx";
import { useFloat } from "../dialogs/Popover.tsx";
import { usePanelShown } from "../layout/panelShown.ts";
import { Menu, type MenuEntry } from "./Menu.tsx";

/** Where the pointer was, in the page's own px. */
export type ActionPoint = { x: number; y: number };

export interface ActionMenuProps {
  /** Whether the menu is drawn. */
  open: boolean;
  /** Called when the menu closes: a press outside it, Esc, a scroll, or an entry that ran. */
  onClose: () => void;
  /** The entries: the kit's own MenuEntry[]. The app says what they do; the kit draws them and runs them. */
  entries: readonly MenuEntry[];
  /** The element it hangs from. A press on it is left to its own click (the key that opens and closes it). */
  anchor?: HTMLElement | null;
  /** Where the pointer was: the menu opens at the pointer (a right-click). */
  point?: ActionPoint | null;
  /** A line over the entries: what the menu is about. */
  title?: string;
  /** The rest of that line: a path, a count. */
  subtitle?: string;
  /** Where the focus goes when the menu closes: the key that opened it. */
  restoreFocusTo?: HTMLElement | null;
  /** A class for the menu's own box. */
  className?: string;
  /** The menu's name (its aria-label). */
  "aria-label"?: string;
}

export interface ActionKeyProps {
  /** The entries: the kit's own MenuEntry[]. The app says what they do; the kit draws them and runs them. */
  entries: readonly MenuEntry[];
  /** A line over the entries: what the menu is about. */
  title?: string;
  /** The rest of that line: a path, a count. */
  subtitle?: string;
  /** The key's name (its aria-label). */
  label?: string;
  /** A class for the key. */
  className?: string;
  /** The key is greyed and does nothing. */
  disabled?: boolean;
  /** Called when the menu opens or closes. */
  onOpenChange?: (open: boolean) => void;
}

/** The rect of a point: nothing of it, but where it is. */
function pointRect(p: ActionPoint): DOMRect {
  return {
    x: p.x,
    y: p.y,
    width: 0,
    height: 0,
    top: p.y,
    bottom: p.y,
    left: p.x,
    right: p.x,
    toJSON: () => ({}),
  };
}

/**
 * The menu of actions: at the pointer (a right-click) or under a key that opens it. It floats on the
 * --z-context layer (a menu at the pointer), held inside the window; Esc, a press outside it, or a scroll closes
 * it, the focus goes into it and back to what opened it. The entries are the kit's MenuEntry[]: the app says what
 * they do, the kit draws them and runs them.
 */
export function ActionMenu({
  open,
  onClose,
  entries,
  anchor = null,
  point = null,
  title,
  subtitle,
  restoreFocusTo = null,
  className,
  "aria-label": label = "Actions",
}: ActionMenuProps) {
  const box = useRef<HTMLDivElement>(null);
  // what it hangs from: the element it is anchored to, or a virtual one at the pointer
  const hang = useMemo(() => {
    if (anchor) return anchor;
    if (!point) return null;
    const el = document.createElement("div");
    el.getBoundingClientRect = () => pointRect(point);
    return el;
  }, [anchor, point]);
  const anchorRef = useRef<HTMLElement | null>(null);
  // the ref is set before the float is placed, so the placement reads the anchor
  useLayoutEffect(() => {
    anchorRef.current = hang;
  }, [hang]);
  const style = useFloat(anchorRef, box, {
    open,
    onLeave: onClose,
    again: hang,
    align: "start",
    side: "below",
    gap: point ? 2 : 6,
  });
  // opened from a panel's content that goes off: it goes with it
  const shown = usePanelShown();
  useEffect(() => {
    if (open && !shown) onClose();
  }, [shown, open]); // eslint-disable-line react-hooks/exhaustive-deps -- as it goes off
  // the key that opens the menu: a press on it is left to its own click
  const triggerRef = useMemo(() => (anchor ? { current: anchor } : undefined), [anchor]);
  const head = useMemo(() => {
    if (!title && !subtitle) return undefined;
    return (
      <span>
        {title && <b style={{ color: "var(--text)" }}>{title}</b>}
        {title && subtitle ? " · " : ""}
        {subtitle}
      </span>
    );
  }, [title, subtitle]);
  const placed = style.visibility !== "hidden";
  const focused = useRef(false);
  // the focus goes into the menu once it is placed, so the keys work there
  useEffect(() => {
    if (!open) {
      focused.current = false;
      return;
    }
    if (focused.current || !placed) return;
    focused.current = true;
    // the ring only for who came by the keyboard: a right-click with nothing focused before would draw it too
    const byKey = !!document.activeElement?.matches(":focus-visible");
    box.current
      ?.querySelector<HTMLElement>('.menu-item:not([aria-disabled="true"])')
      ?.focus({ focusVisible: byKey } as FocusOptions);
  }, [open, placed]);
  const wasOpen = useRef(false);
  useEffect(() => {
    // it closed: the focus goes back to what opened it
    if (wasOpen.current && !open) restoreFocusTo?.focus?.();
    wasOpen.current = open;
  }, [open, restoreFocusTo]);
  useEffect(
    () => () => {
      // it went away (the app closed it): the focus goes back to what opened it
      if (wasOpen.current) restoreFocusTo?.focus?.();
    },
    [restoreFocusTo],
  );
  useEffect(() => {
    // a menu at the pointer has no key to follow: any scroll closes it
    if (!open || !point) return;
    const off = (e: Event) => {
      if (e.target instanceof Node && box.current?.contains(e.target)) return; // its own list
      onClose();
    };
    addEventListener("scroll", off, true);
    return () => removeEventListener("scroll", off, true);
  }, [open, point, onClose]);
  if (!open) return null;
  const room = (style as Record<string, string | undefined>)["--float-room"];
  return createPortal(
    <div
      ref={box}
      className="pop-float"
      style={
        {
          ...style,
          zIndex: "var(--z-context)",
          ...(room ? { maxHeight: room, overflow: "auto" } : {}),
        } as CSSProperties
      }
      data-own-keys
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Menu
        label={label}
        items={[...entries]}
        head={head}
        className={className}
        triggerRef={triggerRef}
        onClose={onClose}
      />
    </div>,
    document.body,
  );
}

/**
 * The key that opens an ActionMenu: the ⋯ on a link, a card, a row. It holds the open state, its own name and the
 * focus that goes back to it when the menu closes.
 */
export function ActionKey({
  entries,
  title,
  subtitle,
  label = "More actions",
  className,
  disabled,
  onOpenChange,
}: ActionKeyProps) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    onOpenChange?.(next);
  };
  const close = () => {
    setOpen(false);
    onOpenChange?.(false);
  };
  return (
    <span ref={wrap} className="menu-key">
      <Key
        round
        size="sm"
        icon="kebab-vertical"
        label={label}
        className={className}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      />
      {open && (
        <ActionMenu
          open
          onClose={close}
          entries={entries}
          anchor={wrap.current}
          title={title}
          subtitle={subtitle}
          restoreFocusTo={wrap.current?.querySelector("button") ?? null}
        />
      )}
    </span>
  );
}
