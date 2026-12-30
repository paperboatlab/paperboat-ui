// A split key (malachite#204, the owner's choice 2026-12-07; new-note-template-p7-3a9f.html): one key in two parts.
// The main press does the usual thing (New note: a blank note); the caret opens a menu of the other ways (Blank note,
// From a template…), the kit's Menu, an unavailable item greyed with its reason, floating out to the page as MenuKey's.
// One look and one Tab stop: the caret is for a pointer, and Alt Down on the key opens the menu from the keyboard with
// its first item focused; Esc closes it and the focus goes back to the key. Key's kinds and sizes, on both parts.
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Key, type KeyProps } from "../controls/Key.tsx";
import { Menu, type MenuEntry } from "./Menu.tsx";
import { Popover, type FloatAlign, type FloatSide } from "../dialogs/Popover.tsx";

export function SplitKey({
  menu,
  items,
  head,
  side,
  align = "end",
  gap,
  caret,
  caretLabel,
  menuClassName,
  className = "",
  onKeyDown,
  ...key
}: KeyProps & {
  /** The menu's name (its aria-label). */
  menu: string;
  /** The other ways, the usual one among them (Blank note, beside From a template…). */
  items: MenuEntry[];
  /** A line over the items that says what the menu is about. */
  head?: ReactNode;
  side?: FloatSide;
  /** Where the menu lines up with the key. Default "end": its right edge under the caret's. */
  align?: FloatAlign;
  /** Between the key and its menu, px. Default 6. */
  gap?: number;
  /** What the caret's part shows before its arrow (a unit whose other choices it opens). */
  caret?: ReactNode;
  /** The caret's name. Default "<menu>: more". */
  caretLabel?: string;
  menuClassName?: string;
}) {
  const [open, setOpen] = useState<false | "pointer" | "keys">(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const close = () => {
    const inside = document.activeElement?.closest(".pop-float");
    setOpen(false);
    if (inside) wrap.current?.querySelector<HTMLButtonElement>("button")?.focus(); // the key, never the caret: one Tab stop
  };
  const keys = (e: KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || key.disabled || !e.altKey || e.key !== "ArrowDown") return;
    e.preventDefault();
    setOpen("keys");
  };
  const look = [key.kind === "confirm-danger" ? "danger confirm" : key.kind, key.size].filter(Boolean).join(" ");
  return (
    <span ref={wrap} className={`split-key${className ? ` ${className}` : ""}`}>
      <Key {...key} aria-keyshortcuts="Alt+ArrowDown" onKeyDown={keys} />
      <button
        type="button"
        className={`key split-caret${look ? ` ${look}` : ""}${open ? " open" : ""}`}
        tabIndex={-1}
        disabled={key.disabled}
        aria-label={caretLabel ?? `${menu}: more`}
        title={caretLabel ?? `${menu}: more`}
        aria-haspopup="menu"
        aria-expanded={!!open}
        onClick={() => setOpen(open ? false : "pointer")}
      >
        {caret}
        <Icon name="chevron-down" />
      </button>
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
