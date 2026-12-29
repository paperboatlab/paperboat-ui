// A list of rows you tick (`multiple`) or choose one of (paperboat-ui#223): each a name in bold and a muted small line,
// with an icon, a group head over the rows of a group, a note under a row, and a find well over it all. One part for
// what Malachite's hub question, Remove from the list, Add to this hub… and the template picker drew, and
// MakePackageDialog's files. Three looks:
//   stack: the box or the radio, the name over its line (a question's rows);
//   line:  the box, an icon, the name and its line at the right in mono, one line each (files; a group's rows indented
//          under its folder);
//   pick:  one chosen: no radio, the chosen row tinted, the name and its line on one line (a picker; double-click picks).
// The rows come and go with the find well's words: the app filters them, as only it knows what a row matches.
import { Fragment, useId, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import type { IconName } from "../icons/iconSet.ts";
import { composing } from "./composing.ts";

/** A row: its `key`, what it is (`head`), its muted line (`sub`). `group` puts it under a head; `note` goes under it. */
export type Choice = {
  key: string;
  head: ReactNode;
  sub?: ReactNode;
  icon?: IconName;
  group?: string;
  /** Greyed and never chosen (a file nothing takes). */
  disabled?: boolean;
  /** On hover: the whole of a name cut short. */
  title?: string;
  note?: ReactNode;
};

export type ChoiceFind = {
  value: string;
  onChange: (value: string) => void;
  /** Its name and its placeholder: "Find a package". */
  label: string;
  autoFocus?: boolean;
  /** Enter in the well (Next…). */
  onEnter?: () => void;
};

export function ChoiceList({
  label,
  rows,
  chosen,
  onChoose,
  multiple,
  look = "stack",
  groupIcon,
  find,
  onPick,
  onEnter,
  className,
}: {
  /** The list's name (its aria-label). */
  label: string;
  rows: Choice[];
  /** The keys ticked (`multiple`), or the one chosen. */
  chosen: readonly string[] | string | null;
  /** A row ticked or unticked (`multiple`: the app flips it), or chosen. */
  onChoose: (key: string) => void;
  multiple?: boolean;
  look?: "stack" | "line" | "pick";
  /** Before each group's head: "package", "folder". */
  groupIcon?: IconName;
  /** A find well over the list. */
  find?: ChoiceFind;
  /** A row double-clicked: picked at once (Next…). */
  onPick?: (key: string) => void;
  /** Enter on a focused row (its radio has the focus once clicked): that row handed on, as Next… would (paperboat-ui#234, malachite#234).
   *  One-of lists only: in a list of boxes Enter stays the dialog's. */
  onEnter?: (key: string) => void;
  /** The list's own place in the app's dialog (its margins, its height). */
  className?: string;
}) {
  const name = useId();
  const on = (key: string) => (Array.isArray(chosen) ? chosen.includes(key) : chosen === key);
  const cls = `choice-list ${look}${className ? ` ${className}` : ""}`;
  const role = multiple ? undefined : "radiogroup";
  const row = (c: Choice) => {
    const input = (
      <input
        type={multiple ? "checkbox" : "radio"}
        name={multiple ? undefined : name}
        checked={on(c.key) && !c.disabled}
        disabled={c.disabled}
        onChange={() => onChoose(c.key)}
        onKeyDown={
          onEnter && !multiple && !c.disabled
            ? (e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onEnter(c.key);
                }
              }
            : undefined
        }
      />
    );
    const more = { title: c.title, onDoubleClick: onPick && !c.disabled ? () => onPick(c.key) : undefined };
    const rowCls = `choice-row${c.disabled ? " none" : ""}${on(c.key) && !c.disabled ? " on" : ""}`;
    return look === "stack" ? (
      <li key={c.key}>
        <label className={rowCls} {...more}>
          {input}
          {c.icon && <Icon name={c.icon} />}
          <span>
            <b className="choice-head">{c.head}</b>
            {c.sub !== undefined && <small>{c.sub}</small>}
          </span>
        </label>
        {c.note && <p className="choice-note">{c.note}</p>}
      </li>
    ) : (
      <Fragment key={c.key}>
        <label className={rowCls} {...more}>
          {input}
          {c.icon && <Icon name={c.icon} />}
          <b className="choice-head">{c.head}</b>
          {c.sub !== undefined && <small>{c.sub}</small>}
        </label>
        {c.note && <p className="choice-note">{c.note}</p>}
      </Fragment>
    );
  };
  const well = find && (
    <label className="well ask">
      <Icon name="search" />
      <input
        value={find.value}
        placeholder={find.label}
        aria-label={find.label}
        spellCheck={false}
        autoFocus={find.autoFocus}
        onChange={(e) => find.onChange(e.target.value)}
        onKeyDown={
          find.onEnter
            ? (e) => {
                if (e.key === "Enter" && !composing(e)) {
                  e.preventDefault();
                  find.onEnter!();
                }
              }
            : undefined
        }
      />
    </label>
  );
  if (look === "stack")
    return (
      <>
        {well}
        <ul className={cls} role={role} aria-label={label}>
          {rows.map(row)}
        </ul>
      </>
    );
  // the rows by group, in the order they first come; a group "" has no head
  const groups = rows.some((r) => r.group !== undefined) ? [...new Set(rows.map((r) => r.group ?? ""))] : null;
  return (
    <>
      {well}
      <div className={cls} role={role ?? "group"} aria-label={label}>
        {groups
          ? groups.map((g) => (
              <div key={g} className="choice-set" role="group" aria-label={g || label}>
                {g && (
                  <div className="choice-group">
                    {groupIcon && <Icon name={groupIcon} />}
                    {g}
                  </div>
                )}
                {rows.filter((r) => (r.group ?? "") === g).map(row)}
              </div>
            ))
          : rows.map(row)}
      </div>
    </>
  );
}
