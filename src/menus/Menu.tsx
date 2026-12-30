// A menu: raised grey, the chosen item has a check in ink (never a bar beside it), an unavailable one
// stays, greyed, and says why at the right and on hover. One submenu level at most (Open recent ›).
// The caller places it (position: absolute) and opens it, or MenuKey does both: a key that opens it, floating out to
// the page under the key.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { useFocusBack } from "../dialogs/focusBack.ts";
import { useInWindow } from "../dialogs/inWindow.ts";
import { commandsHeld } from "./holdKeys.ts";
import { describe } from "../commands/keys.ts";
import { Icon } from "../icons/Icon.tsx";
import { Key, type KeyProps } from "../controls/Key.tsx";
import { Popover, type FloatAlign, type FloatSide } from "../dialogs/Popover.tsx";
import type { IconName } from "../icons/iconSet.ts";

export type MenuItem = {
  id: string;
  label: string;
  icon?: IconName;
  /** Drawn instead of `icon`: an app's or a guide's mark (PickKey's items). */
  mark?: ReactNode;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  why?: string;
  /** What it does, on hover (a disabled item says `why` instead). */
  hint?: string;
  /** Small text at the right, such as a count or where it lives. */
  meta?: string;
  /** What it is for, under its name (a solver to choose). */
  about?: string;
  /** A small word beside its name ("recommended"). */
  tag?: string;
  /** The meta in the accent's text (a version's "unreleased"). */
  accent?: boolean;
  /** A submenu: the item opens it instead of running. */
  sub?: MenuEntry[];
  /** What Ctrl K finds a submenu's entry by (commandItems.ts): its other words, and a sentence that says what it does. */
  alias?: readonly string[];
  description?: string;
  run: () => void;
};

export type MenuEntry =
  | MenuItem
  | "-"
  | { note: string }
  /** A group's name over its items, in mono caps (the owning app's group in a file or tab menu). The items up to the
   *  next line or heading are its group, read out by this name. */
  | { group: string };

/** ↑/↓ among the enabled items of the menu the focus is in (not its submenu's), Home and End to its first and last. */
export function menuArrows(e: KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const here =
    (document.activeElement as HTMLElement | null)?.closest(".menu") ?? e.currentTarget.querySelector(".menu");
  if (!here) return;
  e.preventDefault();
  const items = [...here.querySelectorAll<HTMLElement>('.menu-item:not([aria-disabled="true"])')].filter(
    (i) => i.closest(".menu") === here,
  );
  const i = items.indexOf(document.activeElement as HTMLElement);
  const to =
    e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : i + (e.key === "ArrowDown" ? 1 : -1) + items.length;
  items[to % items.length]?.focus();
}

/** The right-hand side of an item: its key, else its meta, else why it is unavailable. */
export function itemSide(it: { shortcut?: string; meta?: string; accent?: boolean; why?: string; disabled?: boolean }) {
  if (it.shortcut) return <kbd className="menu-shortcut">{describe(it.shortcut)}</kbd>;
  if (it.meta) return <span className={`menu-meta${it.accent ? " acc" : ""}`}>{it.meta}</span>;
  if (it.disabled && it.why) return <span className="menu-meta why">{it.why}</span>;
  return null;
}

/** An item that opens a submenu: on hover, a press, Enter or →; ← goes back, as leaving does. */
export function SubMenu({
  label,
  icon,
  slot,
  items,
  onPick,
}: {
  label: string;
  icon?: ReactNode;
  /** The check's slot, so the label lines up with its neighbours. */
  slot?: boolean;
  items: MenuEntry[];
  onPick: (run: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const byKey = useRef(false);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useInWindow(box, "item", open);
  useEffect(() => {
    if (open && byKey.current) {
      byKey.current = false;
      box.current?.querySelector<HTMLElement>('.menu-item:not([aria-disabled="true"])')?.focus();
    }
  }, [open]);
  return (
    // leaving closes it for a mouse or a pen; a finger lifting off (touch) isn't leaving, so its item can still be tapped
    <div
      className="menu-sub-wrap"
      role="none"
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch") setOpen(false);
      }}
    >
      <button
        ref={btn}
        type="button"
        className="menu-item"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        tabIndex={-1}
        onClick={() => setOpen(true)} // opens or keeps it open: a hover then a click, or a tap (enter, then click), never closes it
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          e.stopPropagation();
          byKey.current = true;
          setOpen(true);
        }}
      >
        <span className="menu-label">
          {slot && <span className="check" />}
          {icon}
          {label}
        </span>
        <Icon name="chevron-right" className="menu-sub-chev" />
      </button>
      {open && (
        <div
          ref={box}
          className="menu menu-sub"
          role="menu"
          aria-label={label}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              btn.current?.focus();
            }
          }}
        >
          <MenuItems items={items} onPick={onPick} />
        </div>
      )}
    </div>
  );
}

/** A menu's entries (the Menu's body, a submenu's, the menu bar's Open recent). */
export function MenuItems({ items, onPick }: { items: MenuEntry[]; onPick: (run: () => void) => void }) {
  const checkable = items.some((i) => typeof i === "object" && "checked" in i && i.checked !== undefined);
  const entry = (it: Exclude<MenuEntry, { group: string }>, n: number) => {
    if (it === "-") return <hr key={n} />;
    if ("note" in it)
      return (
        <div key={n} className="menu-note">
          {it.note}
        </div>
      );
    const icon = it.mark ?? (it.icon && <Icon name={it.icon} />);
    if (it.sub)
      return <SubMenu key={it.id} label={it.label} icon={icon} slot={checkable} items={it.sub} onPick={onPick} />;
    const told = !!(it.about || it.tag);
    return (
      <button
        key={it.id}
        type="button"
        className={told ? "menu-item told" : "menu-item"}
        role={it.checked !== undefined ? "menuitemcheckbox" : "menuitem"}
        aria-checked={it.checked}
        aria-disabled={it.disabled || undefined}
        title={it.disabled ? it.why : it.hint}
        onClick={() => {
          if (!it.disabled && !commandsHeld()) onPick(it.run);
        }}
      >
        <span>
          {checkable && <Icon name="chosen" className="check" />}
          {icon}
          {told ? (
            <span className="menu-words">
              <span>
                {it.label}
                {it.tag && <em className="menu-tag">{it.tag}</em>}
              </span>
              {it.about && <small>{it.about}</small>}
            </span>
          ) : (
            it.label
          )}
        </span>
        {itemSide(it)}
      </button>
    );
  };
  const drawn: ReactNode[] = [];
  for (let n = 0; n < items.length; n++) {
    const it = items[n];
    if (typeof it === "string" || !("group" in it)) {
      drawn.push(entry(it, n));
      continue;
    }
    const inside: ReactNode[] = [];
    for (let next = items[n + 1]; next && next !== "-" && !(typeof next === "object" && "group" in next); ) {
      inside.push(entry(next, ++n));
      next = items[n + 1];
    }
    drawn.push(
      <div key={`group ${it.group}`} role="group" aria-label={it.group}>
        <div className="menu-group" aria-hidden="true">
          {it.group}
        </div>
        {inside}
      </div>,
    );
  }
  return <>{drawn}</>;
}

export function Menu({
  label,
  items,
  onClose,
  triggerRef,
  head,
  className = "",
}: {
  label: string;
  items: MenuEntry[];
  onClose: () => void;
  triggerRef?: { current: HTMLElement | null };
  /** A line over the items that says what the menu is about (a folder's path, where a hub lives). */
  head?: ReactNode;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useDismiss(box, () => onClose(), { triggerRef });
  useFocusBack();
  return (
    <div
      ref={box}
      className={`menu${className ? ` ${className}` : ""}`}
      role="menu"
      aria-label={label}
      data-own-keys
      onKeyDown={menuArrows}
    >
      {head && <div className="menu-head">{head}</div>}
      <MenuItems
        items={items}
        onPick={(run) => {
          run();
          onClose();
        }}
      />
    </div>
  );
}

/**
 * A key that opens a menu: ⋯ on a card, a chip that picks a value. The open state, `aria-haspopup`/`aria-expanded`
 * and the placing are here, once: the menu floats out to the page under the key (a Popover, bare), or over it with no
 * room below. A press on the key toggles it; an item runs and closes it; Esc closes it and puts the focus back on the
 * key. Opened from the keyboard, the focus goes to its first item. `plain` keeps the app's own button (a chip, a well:
 * only `className`, `title`, `label` as its name, and the children); otherwise it is a kit Key with the Key's props.
 * `className` goes on the button; the flex item in the app's row is the `.menu-key` wrapper round it.
 */
export function MenuKey({
  menu,
  items,
  head,
  side,
  align,
  gap,
  plain,
  menuClassName,
  className,
  title,
  children,
  onClick,
  ...key
}: KeyProps & {
  /** The menu's name (its aria-label). */
  menu: string;
  items: MenuEntry[];
  /** A line over the items that says what the menu is about. */
  head?: ReactNode;
  side?: FloatSide;
  align?: FloatAlign;
  /** Between the key and its menu, px. Default 6. */
  gap?: number;
  plain?: boolean;
  menuClassName?: string;
}) {
  const [open, setOpen] = useState<false | "pointer" | "keys">(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const close = () => {
    const inside = document.activeElement?.closest(".pop-float");
    setOpen(false);
    if (inside) wrap.current?.querySelector("button")?.focus();
  };
  // Enter or Space on a button is a click with no pointer (detail 0)
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    setOpen(open ? false : e.detail === 0 ? "keys" : "pointer");
    onClick?.(e);
  };
  const aria = { "aria-haspopup": "menu" as const, "aria-expanded": !!open };
  return (
    <span ref={wrap} className={open ? "menu-key pb-menu-open" : "menu-key"}>
      {plain ? (
        <button
          type="button"
          className={className}
          title={title}
          aria-label={key.label}
          {...aria}
          disabled={key.disabled}
          onClick={press}
        >
          {children}
        </button>
      ) : (
        <Key {...key} className={className} title={title} {...aria} onClick={press}>
          {children}
        </Key>
      )}
      {open && (
        <Popover
          anchor={wrap}
          label={menu}
          side={side}
          align={align}
          gap={gap}
          bare
          autoFocus={open === "keys"}
          onClose={close}
        >
          <Menu label={menu} items={items} head={head} className={menuClassName} triggerRef={wrap} onClose={close} />
        </Popover>
      )}
    </span>
  );
}
