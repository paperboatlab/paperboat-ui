// A dropdown: a well that shows the choice and a chevron, opening the kit's Menu with the choice checked, as the
// folder well after the menu bar does (REBRAND "Hub": its icon, name, chevron). Settings' choices (the editor's Keys,
// Theme, Font…) and any other pick among a few named values. A native <select> in a well had its arrow taken away
// (`.well select { all: unset }`) and read as a text field: nobody found Vim under "Standard". ↑/↓ or Enter open it;
// the menu opens upward where there is no room under the well (the foot of a Settings page). The menu floats out to
// the page (a portal, fixed): a canvas doesn't clip it, zoom it or stack a node over it, and a press on it stays inside
// the card or dialog the well is on. Letters pick by name, as a native select's; Tab leaves the open menu. `custom`
// adds Custom… under the options: it turns the same popup into a number field (between limits, ↑ ↓ step, Enter
// sets, Esc keeps the old value), and the well shows a value that is no option with its unit (7.5×).
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { customText, parseCustom, stepCustom, type CustomValue } from "./customValue.ts";
import { FLOATS_FROM_FIELD } from "../dialogs/dismissModel.ts";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { usePanelShown } from "../layout/panelShown.ts";
import { Icon } from "../icons/Icon.tsx";
import type { IconName } from "../icons/iconSet.ts";
import { Menu, type MenuEntry } from "../menus/Menu.tsx";
import { useFloat } from "../dialogs/Popover.tsx";
import { typeAhead } from "./typeAhead.ts";
import { composing } from "./composing.ts";

export type SelectOption<T> = {
  value: T;
  label: string;
  /** Drawn before its name, in the menu and in the well. */
  icon?: IconName;
  /** Small text at the menu item's right. */
  meta?: string;
  /** What it is for, under its name (a solver). */
  about?: string;
  /** A small word beside its name ("recommended"). */
  tag?: string;
  /** The heading it stands under; options with the same one stand together. */
  group?: string;
  disabled?: boolean;
  why?: string;
};

export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  size,
  readOnly,
  disabled,
  className = "",
  title,
  custom,
}: {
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
  /** A number of the user's own, under the options (a number Select only). */
  custom?: T extends number ? CustomValue : never;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false); // the popup holds the custom field instead of the menu
  const toField = useRef(false); // Custom… picked: the menu closing after it opens the field instead
  const trigger = useRef<HTMLButtonElement>(null);
  const float = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const valueId = useId();
  const chosen = options.find((o) => o.value === value);
  const own = !!custom && !chosen && typeof value === "number"; // a custom value is set
  const shown = chosen?.label ?? (custom && typeof value === "number" ? customText(value, custom) : String(value));
  const still = readOnly || disabled;

  // below the well, unless the window runs out there and above has more room; a list taller than its side's room
  // scrolls (`--float-room`). Placed as a Popover is (useFloat): in the page's own px, and closed by a wheel elsewhere,
  // a scroll that moves the well (a pane or the page scrolled) or a resize, as it would be left where it opened
  useEffect(() => {
    if (!open) setEditing(false);
  }, [open]);
  const at = useFloat(trigger, float, { open, minWidth: true, again: editing, onLeave: () => setOpen(false) }); // the field is smaller than the menu: placed again
  const placed = open && at.visibility !== "hidden";
  useLayoutEffect(() => {
    // shown (a hidden item takes no focus): the choice in view and focused
    if (!placed) return;
    const item =
      float.current?.querySelectorAll<HTMLElement>(".menu-item")[options.findIndex((o) => o.value === value)];
    item?.scrollIntoView({ block: "nearest" });
    item?.focus({ preventScroll: true });
  }, [placed]); // eslint-disable-line react-hooks/exhaustive-deps -- once placed

  /** The option index the letters typed so far pick, from `from`; -1 for none. */
  const pick = (key: string, from: number) => {
    const t = typed.current,
      now = Date.now();
    t.text = (now - t.at < 700 ? t.text : "") + key.toLowerCase();
    t.at = now;
    return typeAhead(options, t.text, from);
  };
  const letter = (e: KeyboardEvent) => e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
  const keys = (e: KeyboardEvent) => {
    if (still || open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
    } else if (letter(e)) {
      // closed, a letter picks, as a native select's
      const i = pick(
        e.key,
        options.findIndex((o) => o.value === value),
      );
      if (i >= 0 && options[i].value !== value) onChange(options[i].value);
    }
  };
  const menuKeys = (e: KeyboardEvent) => {
    e.stopPropagation(); // a portal's keys still bubble up React's tree: not to a canvas node (its arrows move it)
    if (composing(e)) return;
    if (e.key === "Tab") {
      close();
      return;
    } // out of the menu: focus back on the well, and Tab goes on from there
    if (editing || !letter(e)) return;
    const items = [...(float.current?.querySelectorAll<HTMLElement>(".menu-item") ?? [])];
    const i = pick(e.key, Math.max(0, items.indexOf(document.activeElement as HTMLElement)));
    if (i >= 0) items[i]?.focus();
  };
  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  useDismiss(float, () => close(), { enabled: editing, triggerRef: trigger });
  // in a panel's content that goes off, its menu goes with it
  const panelShown = usePanelShown();
  useEffect(() => {
    if (!panelShown) setOpen(false);
  }, [panelShown]);
  const items = options.flatMap((o, i): MenuEntry[] => {
    const item = {
      id: String(o.value),
      label: o.label,
      icon: o.icon,
      meta: o.meta,
      about: o.about,
      tag: o.tag,
      disabled: o.disabled,
      why: o.why,
      checked: o.value === value,
      run: () => onChange(o.value),
    };
    return o.group && o.group !== options[i - 1]?.group ? [{ group: o.group }, item] : [item];
  });

  return (
    <span className={`select-wrap${className ? ` ${className}` : ""}`}>
      <button
        ref={trigger}
        type="button"
        className={`well select${size ? ` ${size}` : ""}${readOnly ? " read-only" : ""}`}
        aria-label={label}
        aria-describedby={valueId}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-readonly={readOnly || undefined}
        disabled={disabled}
        title={title}
        data-value={String(value)}
        onClick={() => !still && setOpen((o) => !o)}
        onKeyDown={keys}
      >
        {chosen?.icon && <Icon name={chosen.icon} />}
        <span id={valueId} className="select-value">
          {shown}
        </span>
        {!readOnly && <Icon name="chevron-down" className="chev" />}
      </button>
      {open &&
        createPortal(
          <div ref={float} className="select-float" {...{ [FLOATS_FROM_FIELD]: "" }} style={at} onKeyDown={menuKeys}>
            {editing && custom ? (
              <CustomField
                label={label}
                value={typeof value === "number" ? value : custom.min}
                custom={custom}
                onSet={(v) => {
                  close();
                  if (v !== value) onChange(v as T);
                }}
                onCancel={close}
              />
            ) : (
              <Menu
                label={label}
                className="select-menu"
                triggerRef={trigger}
                onClose={() => {
                  if (toField.current) {
                    toField.current = false;
                    setEditing(true);
                  } else close();
                }}
                items={
                  custom
                    ? [
                        ...items,
                        "-",
                        {
                          id: "custom",
                          label: own ? `${custom.label ?? "Custom"} (${shown})…` : (custom.label ?? "Custom…"),
                          checked: own,
                          run: () => {
                            toField.current = true;
                          },
                        },
                      ]
                    : items
                }
              />
            )}
          </div>,
          document.body,
        )}
    </span>
  );
}

/** Custom…'s field, in the Select's popup: focused with its value selected; Enter sets it, Esc leaves it. */
function CustomField({
  label,
  value,
  custom,
  onSet,
  onCancel,
}: {
  label: string;
  value: number;
  custom: CustomValue;
  onSet: (v: number) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(String(value));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, []);
  const typed = parseCustom(text, custom);
  const big = custom.bigStep ?? custom.step * 10;
  return (
    <div className="menu select-custom" role="group" aria-label={label}>
      <label className="menu-note" htmlFor={`${label}-custom`}>
        {label}
      </label>
      <span className="select-custom-row">
        <span className={`well sm${typed === undefined ? " error" : ""}`}>
          <input
            ref={input}
            id={`${label}-custom`}
            inputMode="decimal"
            spellCheck={false}
            value={text}
            aria-invalid={typed === undefined}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (composing(e)) return;
              if (e.key === "Enter") {
                e.preventDefault();
                if (typed !== undefined) onSet(typed);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onCancel();
              } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                setText(String(stepCustom(typed ?? value, e.key === "ArrowUp" ? 1 : -1, e.shiftKey, custom)));
              }
            }}
          />
        </span>
        {custom.unit && <span className="select-custom-unit">{custom.unit}</span>}
      </span>
      <span className="menu-note">
        {customText(custom.min, custom)} to {customText(custom.max, custom)} · ↑↓ {custom.step}, Shift {big} · Enter
        sets
      </span>
    </div>
  );
}
