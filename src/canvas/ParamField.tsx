// A number param typed as in a block diagram's dialog: a number, a variable's name or a formula of them (`kp / 5`).
// Typing a name lists the variables it may mean, each with its type line and value; ↓ with no name typed lists them
// all (one taken then replaces the value). ↑ ↓ pick, Tab, Enter or a click takes one, Esc hides the list (again:
// undoes the edit). Leaving the field or Enter sets the param: a number, `{ var }` for a variable's name alone,
// `{ expr }` for anything else. Bound, it shows the name or formula in an ink outline. The list floats on the body
// (no canvas clips it) yet is the field's surface: a click on it, or Esc while it shows, leaves the card open. Any other
// Esc undoes the edit, in a floating card too, which closes on it.
// `matrix`: a matrix param, its rows as typed ("1 0; 0 1") or a matrix variable's name; no formula.
// `readOnly` (an example opened read-only): the text shows, selectable, out of its well, with no list and no change.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FLOATS_FROM_FIELD } from "../dialogs/dismissModel.ts";
import { useLatest } from "../hooks/useLatest.ts";
import { isRef, nameAt, paramText, parseMatrixParam, parseParam, suggestVars, type VarHint } from "./bindings.ts";
import type { ParamValue } from "./types.ts";
import { composing } from "../controls/composing.ts";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function ParamField({
  value,
  fallback,
  vars,
  onChange,
  disabled,
  readOnly,
  label,
  matrix,
}: {
  value: ParamValue | undefined;
  /** Shown while `value` is unset: the param's default. */
  fallback: number | string;
  /** A matrix param: rows or a variable's name, never a formula. */
  matrix?: boolean;
  vars: readonly VarHint[];
  onChange: (v: ParamValue) => void;
  disabled?: boolean;
  readOnly?: boolean;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState<string | null>(null); // null: not editing, show the value
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);
  const [hidden, setHidden] = useState(false); // Esc hid the list
  const [all, setAll] = useState(false); // ↓ with no name typed: every variable
  const undo = useRef(false);
  // The edit as typed, set at once (state lags a render): what a field removed while editing still sets.
  const pending = useRef<string | null>(null);
  const shown = text ?? paramText(value ?? fallback);
  const open = text !== null && !hidden && !readOnly;
  const at = open ? nameAt(text, caret) : null;
  const hits = at ? suggestVars(vars, at.word) : open && all ? vars : [];
  const sel = Math.min(pick, Math.max(0, hits.length - 1));

  /** Set the param from the edit `typed`: a number, a variable's name or a formula; nothing when unchanged. */
  const commit = (typed: string | null) => {
    const names = vars.map((x) => x.name);
    const v =
      typed === null || readOnly ? undefined : matrix ? parseMatrixParam(typed, names) : parseParam(typed, names);
    if (v !== undefined && !same(v, value)) onChange(v);
  };
  // A press outside a floating card closes it before the field loses focus, so no blur comes: set the param as
  // the field goes, as leaving it would have.
  const last = useRef(commit);
  useLayoutEffect(() => {
    last.current = commit;
  });
  useEffect(() => () => last.current(pending.current), []);
  // A floating card closes on Escape from `document`, before the field hears the key, and the field sets what was
  // typed as it goes: hear it on the window, ahead of that, and drop the edit. An Escape for the list isn't one.
  const editing = text !== null;
  const before = useLatest(paramText(value ?? fallback));
  useEffect(() => {
    if (!editing) return;
    const drop = (e: KeyboardEvent) => {
      const field = input.current;
      if (e.key !== "Escape" || composing(e) || !field || e.target !== field) return;
      if (field.getAttribute("aria-expanded") === "true") return;
      pending.current = null;
      setText(before.current);
    };
    window.addEventListener("keydown", drop, true);
    return () => window.removeEventListener("keydown", drop, true);
  }, [editing]);

  const edit = (next: string, to: number) => {
    pending.current = next;
    setText(next);
    setCaret(to);
    setPick(0);
    setHidden(false);
    setAll(false);
  };
  const take = (h: VarHint) => {
    if (text === null) return;
    const to = (at?.from ?? 0) + h.name.length;
    edit(at ? text.slice(0, at.from) + h.name + text.slice(caret) : h.name, to);
    requestAnimationFrame(() => input.current?.setSelectionRange(to, to));
  };
  useEffect(() => void list.current?.children[sel]?.scrollIntoView({ block: "nearest" }), [sel, hits.length]); // a browser may return a promise: no cleanup
  const box = hits.length ? input.current?.getBoundingClientRect() : undefined;

  return (
    <>
      <input
        ref={input}
        className={`param-well param-expr nodrag nowheel${isRef(value) && text === null ? " bound" : ""}${readOnly ? " read-only" : ""}`}
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={hits.length > 0}
        disabled={disabled}
        readOnly={readOnly}
        spellCheck={false}
        autoComplete="off"
        value={shown}
        style={{ width: `${Math.min(24, Math.max(8, shown.length + 2))}ch` }}
        title={isRef(value) ? ("var" in value ? `Bound to ${value.var}` : `ƒ ${value.expr}`) : undefined}
        onFocus={(e) => {
          edit(e.currentTarget.value, e.currentTarget.selectionStart ?? 0);
          setHidden(true); // the list waits for typing
          pending.current = null; // and so does the edit: a field only entered and left sets nothing
        }}
        onChange={(e) => !readOnly && edit(e.target.value, e.target.selectionStart ?? e.target.value.length)}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
        onBlur={() => {
          const typed = undo.current ? null : pending.current;
          undo.current = false;
          pending.current = null;
          setText(null);
          commit(typed);
        }}
        onKeyDown={(e) => {
          if (composing(e)) return;
          if (!hits.length && e.key === "ArrowDown" && vars.length && text !== null && !readOnly) {
            e.preventDefault();
            setAll(true);
            setHidden(false);
            setPick(0);
          } else if (hits.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setPick((sel + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length);
          } else if (hits.length && (e.key === "Tab" || (e.key === "Enter" && hits[sel].name !== at?.word))) {
            e.preventDefault();
            take(hits[sel]);
          } else if (e.key === "Escape" && hits.length) {
            e.stopPropagation();
            setHidden(true);
          } else if (e.key === "Enter" || e.key === "Escape") {
            undo.current = e.key === "Escape";
            e.currentTarget.blur();
          }
        }}
      />
      {box &&
        createPortal(
          <div
            ref={list}
            className="param-hints"
            role="listbox"
            {...{ [FLOATS_FROM_FIELD]: "" }}
            aria-label={`Variables for ${label}`}
            style={
              box.bottom + 4 + Math.min(hits.length * 44, 320) > innerHeight
                ? { left: box.left, bottom: innerHeight - box.top + 4 }
                : { left: box.left, top: box.bottom + 4 }
            }
          >
            {hits.map((h, i) => (
              <div
                key={h.name}
                role="option"
                aria-selected={i === sel}
                className="param-hint"
                onMouseEnter={() => setPick(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  take(h);
                }}
              >
                <span>
                  <b>{h.name}</b>
                  <small>{h.type}</small>
                </span>
                <em>{h.value}</em>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
