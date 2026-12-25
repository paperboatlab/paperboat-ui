// A slider: a value picked by feel between two ends that have a word each ("slower", "faster"), its name over it. For a
// value whose number says little by itself; one that is typed is a NumberField. It is the browser's own range input, so the
// arrows, Page Up and Page Down, Home and End move it. `readOnly` (an example): it shows where it stands, focusable and read
// out, but doesn't move; `disabled`: greyed.
import { useId } from "react";

export function Slider({
  label,
  ends,
  value,
  min = 0,
  max = 1,
  step = "any",
  says,
  onChange,
  title,
  readOnly,
  disabled,
}: {
  label: string;
  /** The words under its ends: what less of it is, and what more. */
  ends: readonly [string, string];
  value: number;
  /** Its ends' values. Default 0 and 1. */
  min?: number;
  max?: number;
  /** Between two values it can take. Default "any": every one, and an arrow moves it a hundredth of its length. */
  step?: number | "any";
  /** The value in words, read out in the number's place ("60°", "twice as fast"). */
  says?: string;
  /** Hears it at each move, while it is dragged. */
  onChange: (value: number) => void;
  /** Its hint: why it can't move, when it can't. */
  title?: string;
  /** Shows where it stands but doesn't move (an example opened read-only). */
  readOnly?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const cls = ["pb-slider", readOnly && "read-only", disabled && "disabled"].filter(Boolean).join(" ");
  return (
    <div className={cls} title={title}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={says}
        aria-describedby={`${id}-ends`}
        aria-readonly={readOnly || undefined}
        disabled={disabled}
        // a range input has no read-only of its own: it is set back to its value, and a press or a key does nothing
        onChange={(e) => {
          if (!readOnly) onChange(Number(e.target.value));
        }}
      />
      <span className="pb-slider-ends" id={`${id}-ends`}>
        <small>{ends[0]}</small>
        <small>{ends[1]}</small>
      </span>
    </div>
  );
}
