import { useState, type InputHTMLAttributes } from "react";
import { Icon } from "../icons/Icon.tsx";
import { composing } from "./composing.ts";

/** The number in `text`, if it is a whole, finite number that `valid` accepts. */
export function parseNumber(text: string, valid: (v: number) => boolean = () => true): number | undefined {
  if (text.trim() === "") return undefined;
  const v = Number(text);
  return Number.isFinite(v) && valid(v) ? v : undefined;
}

/**
 * A number you type freely: what you type stays while you edit (`-`, `-0.`, `1e-`, an empty
 * field), and the value changes whenever the text is a number `valid` accepts. Leaving the
 * field (or Enter) shows the value again; Escape too. `readOnly` (an example opened read-only): the value
 * shows, selectable and copyable, out of its well (`.read-only`), and never changes.
 * `arrows`: a number from `min` to `max` with an up and a down arrow at the field's end, and the arrow
 * keys, each a step of 1; what is typed outside them isn't taken.
 */
export function NumberField({
  value,
  onChange,
  valid,
  readOnly,
  className,
  arrows,
  ...rest
}: {
  value: number;
  onChange: (v: number) => void;
  valid?: (v: number) => boolean;
  readOnly?: boolean;
  arrows?: { min: number; max: number };
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const [text, setText] = useState<string | null>(null); // null: not editing, show the value
  const takes = arrows ? (v: number) => v >= arrows.min && v <= arrows.max && (valid?.(v) ?? true) : valid;
  /** A step up or down from the value, to the bounds at the most; what was being typed gives way to it. */
  const step = (by: number) => {
    if (!arrows || readOnly) return;
    setText(null);
    const v = Math.min(arrows.max, Math.max(arrows.min, value + by));
    if (v !== value) onChange(v);
  };
  const field = (
    <input
      {...(arrows && {
        role: "spinbutton",
        "aria-valuenow": value,
        "aria-valuemin": arrows.min,
        "aria-valuemax": arrows.max,
      })}
      {...rest}
      className={readOnly ? [className, "read-only"].filter(Boolean).join(" ") : className}
      readOnly={readOnly}
      type="text"
      inputMode="decimal"
      spellCheck={false}
      value={text ?? String(value)}
      onChange={(e) => {
        if (readOnly) return;
        setText(e.target.value);
        const v = parseNumber(e.target.value, takes);
        if (v !== undefined && v !== value) onChange(v);
      }}
      onBlur={(e) => {
        setText(null);
        rest.onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (!composing(e) && (e.key === "Enter" || e.key === "Escape")) e.currentTarget.blur();
        if (arrows && (e.key === "ArrowUp" || e.key === "ArrowDown") && !composing(e)) {
          e.preventDefault();
          step(e.key === "ArrowUp" ? 1 : -1);
        }
        rest.onKeyDown?.(e);
      }}
    />
  );
  if (!arrows) return field;
  const fixed = readOnly || rest.disabled;
  // the keys have the arrow keys: Tab goes past them
  return (
    <span className="number-arrows">
      {field}
      <span className="number-arrows-keys">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Up"
          disabled={fixed || value >= arrows.max}
          onClick={() => step(1)}
        >
          <Icon name="chevron-down" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Down"
          disabled={fixed || value <= arrows.min}
          onClick={() => step(-1)}
        >
          <Icon name="chevron-down" />
        </button>
      </span>
    </span>
  );
}
