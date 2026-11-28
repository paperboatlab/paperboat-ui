// A dropdown: a well that shows the choice and a chevron, opening the kit's Menu with the choice checked, as the
// folder well after the menu bar does (REBRAND "Hub": its icon, name, chevron). Settings' choices (the editor's Keys,
// Theme, Font…) and any other pick among a few named values. A native <select> in a well had its arrow taken away
// (`.well select { all: unset }`) and read as a text field: nobody found Vim under "Standard". ↑/↓ or Enter open it;
// the menu opens upward where there is no room under the well (the foot of a Settings page).
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "./Icon.tsx";
import { Menu } from "./Menu.tsx";

export type SelectOption<T> = { value: T; label: string; /** Small text at the menu item's right. */ meta?: string; disabled?: boolean; why?: string };

export function Select<T extends string | number>({ label, value, options, onChange, size, readOnly, disabled, className = "", title }: {
  /** What it chooses (aria-label, the menu's name). */
  label: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  size?: "sm";
  /** An example opened read-only: the choice shows, out of its well, and doesn't open. */
  readOnly?: boolean;
  disabled?: boolean;
  className?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [end, setEnd] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const chosen = options.find((o) => o.value === value);
  const still = readOnly || disabled;

  // below the well, unless that runs out of the scrolling box it sits in (or the window): then above it
  useLayoutEffect(() => {
    if (!open) return;
    const menu = wrap.current?.querySelector<HTMLElement>(".menu");
    const at = trigger.current?.getBoundingClientRect();
    if (!menu || !at) return;
    let floor = window.innerHeight, wall = window.innerWidth;
    for (let p = wrap.current?.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/auto|scroll|hidden/.test(s.overflowY + s.overflowX)) { const r = p.getBoundingClientRect(); floor = Math.min(floor, r.bottom); wall = Math.min(wall, r.right); break; }
    }
    setUp(at.bottom + 6 + menu.offsetHeight > floor && at.top - 6 - menu.offsetHeight > 0);
    setEnd(at.left + menu.offsetWidth > wall);
    menu.querySelector<HTMLElement>('.menu-item[aria-checked="true"]')?.focus({ preventScroll: true });
  }, [open]);

  const keys = (e: KeyboardEvent) => {
    if (still || open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); }
  };
  const close = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }); };

  return (
    <span ref={wrap} className={`select-wrap${className ? ` ${className}` : ""}`}>
      <button ref={trigger} type="button" className={`well select${size ? ` ${size}` : ""}${readOnly ? " read-only" : ""}`}
        aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-readonly={readOnly || undefined} disabled={disabled}
        title={title} data-value={String(value)} onClick={() => !still && setOpen((o) => !o)} onKeyDown={keys}>
        <span className="select-value">{chosen?.label ?? String(value)}</span>
        {!readOnly && <Icon name="chevron-down" size={14} className="chev" />}
      </button>
      {open && (
        <Menu label={label} className={`select-menu${up ? " up" : ""}${end ? " end" : ""}`} triggerRef={trigger} onClose={close}
          items={options.map((o) => ({ id: String(o.value), label: o.label, meta: o.meta,
            disabled: o.disabled, why: o.why, checked: o.value === value, run: () => onChange(o.value) }))} />
      )}
    </span>
  );
}
