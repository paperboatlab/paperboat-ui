// One setting on a block's card or a station object's plate: its name left, its value right in a well (mono,
// right-aligned; focus the ink ring), its unit after it. A value bound to a variable shows the variable's name in
// an ink outline (a formula marked ƒ) and what it comes to in grey, a matrix by its shape; a click opens the binding (`onBound`), which
// is the app's (its variables live there). Given `vars`, a number param is typed instead (ParamField): a number,
// a variable's name or a formula, with the number variables suggested as you type (↓ lists them); a matrix param
// likewise takes its rows or a matrix variable's name; a variable param (the Variable block's) is a list of them all. `readOnly` (an example opened
// read-only): every kind shows its value out of its well and can't change; a bound value still opens (`onBound`).
import type { ReactNode } from "react";
import { hintsFor, isRef, type VarHint } from "./bindings.ts";
import { ParamField } from "./ParamField.tsx";
import { NumberField } from "../controls/NumberField.tsx";
import { useFinishedText } from "../controls/TextField.tsx";
import { Switch } from "../controls/controls.tsx";
import { Select, type SelectOption } from "../controls/Select.tsx";
import { matrixOf, matrixPeek } from "../values/matrix.ts";
import type { ParamDef, ParamValue } from "./types.ts";

/** What a bound value comes to: a matrix by its shape, `[4×4]`, and its values on hover, as in a caption, so that the
 *  card keeps its width. */
function Comes({ to, matrix }: { to: string; matrix: boolean }) {
  const m = matrix && matrixOf(to);
  if (!m) return <em>{to}</em>;
  return (
    <em
      title={matrixPeek(m)
        .map((row) => row.join("  "))
        .join("\n")}
    >{`[${m.length}×${m[0].length}]`}</em>
  );
}

const WIDE = new Set<ParamDef["type"]>(["matrix", "text", "file", "key"]);

export function ParamRow({
  def,
  value,
  onChange,
  disabled,
  readOnly,
  onBound,
  computed,
  label,
  vars,
  lines,
  waits,
  choice,
}: {
  def: ParamDef;
  value: ParamValue | undefined;
  onChange: (v: ParamValue) => void;
  disabled?: boolean;
  /** Shows the value but doesn't change it (an example opened read-only). */
  readOnly?: boolean;
  /** A bound value was clicked: show the variable, edit it, or unbind. */
  onBound?: () => void;
  /** What a bound value comes to, shown after its chip. */
  computed?: string;
  /** Its label; default the param's id. */
  label?: string;
  /** The variables a number param may be typed as (ParamField); without, it takes numbers and binds by `onBound`. */
  vars?: readonly VarHint[];
  /** A text of several lines: its field is wider and grows with what is in it. */
  lines?: boolean;
  /** A text is set when it is finished (TextField), not at every key: for one that acts at once, as a block's ports. */
  waits?: boolean;
  /** What an app says of an enum's choice, at its right in the menu (`meta`), or why it can't be picked now. */
  choice?: (option: string) => Pick<SelectOption<string>, "meta" | "disabled" | "why">;
}) {
  const name = label ?? def.id;
  const text = typeof value === "string" ? value : String(def.default);
  const finished = useFinishedText({ value: text, onDone: onChange }, { readOnly, disabled, lines });
  const typing = waits
    ? finished
    : { value: text, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  const unit = "unit" in def && def.unit ? <span className="unit">{def.unit}</span> : null;
  let field: ReactNode;
  if (vars && (def.type === "number" || def.type === "matrix")) {
    field = (
      <>
        <ParamField
          label={name}
          value={value}
          fallback={def.default}
          vars={hintsFor(vars, def.type)}
          matrix={def.type === "matrix"}
          disabled={disabled}
          readOnly={readOnly}
          onChange={onChange}
        />
        {isRef(value) && computed !== undefined && <Comes to={computed} matrix={def.type === "matrix"} />}
      </>
    );
  } else if (vars && def.type === "variable") {
    const now = typeof value === "string" ? value : def.default;
    const names = vars.map((v) => v.name);
    field = (
      <Select
        label={name}
        size="sm"
        className="param-select nodrag nowheel nokey"
        readOnly={readOnly}
        disabled={disabled}
        value={now}
        onChange={onChange}
        options={[
          ...(!now ? [{ value: "", label: "pick a variable", disabled: true }] : []),
          ...(now && !names.includes(now) ? [{ value: now, label: `${now} (none now)` }] : []),
          ...vars.map((v) => ({ value: v.name, label: v.name, meta: v.type })),
        ]}
      />
    );
  } else if (isRef(value)) {
    const formula = "expr" in value;
    field = (
      <>
        <button
          type="button"
          className="param-bound nodrag"
          disabled={disabled}
          title={formula ? `ƒ ${value.expr}` : `Bound to ${value.var}`}
          onClick={onBound}
        >
          {formula ? `ƒ ${value.expr}` : value.var}
        </button>
        {computed !== undefined && <Comes to={computed} matrix={def.type === "matrix"} />}
      </>
    );
  } else if (def.type === "number") {
    field = (
      <NumberField
        className="param-well nodrag"
        aria-label={name}
        disabled={disabled}
        readOnly={readOnly}
        value={typeof value === "number" ? value : def.default}
        onChange={onChange}
      />
    );
  } else if (def.type === "boolean") {
    field = (
      <Switch
        label={name}
        readOnly={readOnly}
        checked={typeof value === "boolean" ? value : def.default}
        onChange={(on) => {
          if (!disabled) onChange(on);
        }}
      />
    );
  } else if (def.type === "enum") {
    field = (
      <Select
        label={name}
        size="sm"
        className="param-select nodrag nowheel nokey"
        readOnly={readOnly}
        disabled={disabled}
        value={typeof value === "string" ? value : def.default}
        onChange={onChange}
        options={def.options.map((o) => ({ value: o, label: o, ...choice?.(o) }))}
      />
    );
  } else if (lines) {
    field = (
      <textarea
        className={`param-well text lines nodrag nowheel${readOnly ? " read-only" : ""}`}
        aria-label={name}
        disabled={disabled}
        readOnly={readOnly}
        spellCheck={false}
        {...typing}
      />
    );
  } else {
    field = (
      <input
        className={`param-well text nodrag${readOnly ? " read-only" : ""}`}
        aria-label={name}
        disabled={disabled}
        readOnly={readOnly}
        spellCheck={false}
        {...typing}
      />
    );
  }
  const row = (
    <>
      <label className="param-label">{name}</label>
      <span className="param-field">
        {field}
        {unit}
      </span>
    </>
  );
  // A matrix, a list or a text is as wide as its row lets it: beside a short name it has more room than the column.
  return WIDE.has(def.type) ? <div className="param-row">{row}</div> : row;
}
