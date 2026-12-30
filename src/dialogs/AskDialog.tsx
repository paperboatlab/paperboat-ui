// The small dialog that asks for a word or a yes (New folder, Rename, Move to the trash?), one for every app: the kit
// Dialog with Cancel, the safe choice, at the left (it shows Esc, which takes it) and the answer's key at the right. With
// a `label` it asks for a value in a well (named at its right, the value selected so typing replaces it; Enter answers; OK
// only with something in it): a form. Without one it is a confirm, a question: `note` says what happens, and `danger`
// makes the key red when it can't be taken back. A confirm opens on its answer, but one with a `danger` key on Cancel
// (never on a red key, so Enter deletes nothing), and `safe` does the same for one that isn't red. `choices`
// adds a pick under the field (New file's type). A `note` that is a function is said under the field, again as the
// value (or the pick) changes: where the answer goes ("In runs/ as pump-3-at-40.md"). It closes before it answers, so an
// answer that asks again stays open, with its own value.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog } from "./Dialog.tsx";
import { Key } from "../controls/Key.tsx";
import { Select, type SelectOption } from "../controls/Select.tsx";
import { composing } from "../controls/composing.ts";

export type Ask = {
  title: string;
  /** Its help id (Dialog's `help`): F1 opens its page in the app's docs. */
  help?: string;
  /** The question in words, over the field; a confirm's whole body. A function of the value typed (trimmed) and the
   *  pick: said under the field instead, as they change (where the answer goes, what it will be called). */
  note?: ReactNode | ((value: string, choice?: string) => ReactNode);
  /** Asks for a value: what it is (the field's name, at its right). Without it, a confirm. */
  label?: string;
  value?: string;
  placeholder?: string;
  /** The answer's key: Create, Rename, Move to trash. */
  ok: string;
  /** The answer can't be taken back: its key is red, and the focus starts on Cancel (never on a red key), so Enter and
   *  Space keep things as they are. */
  danger?: boolean;
  /** The same for a confirm that isn't red but loses something for good (Overwrite): Cancel is the default. A field has
   *  the focus either way. */
  safe?: boolean;
  /** A press outside doesn't answer it (Dialog's `wait`): Esc and Cancel do. */
  wait?: boolean;
  /** A pick under the field, its first option chosen unless `value` says. */
  choices?: { label: string; options: readonly SelectOption<string>[]; value?: string };
  /** The value typed, trimmed ("" for a confirm), and the pick. */
  run: (value: string, choice?: string) => unknown;
};

export function AskDialog({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  // an answer that asks again sets the next ask as this one closes: one render, so this stays mounted. Each ask gets
  // its own field (its value, its pick, the focus), keyed by the ask
  const asked = useRef<{ ask: Ask; n: number }>({ ask, n: 0 });
  if (asked.current.ask !== ask) asked.current = { ask, n: asked.current.n + 1 };
  return <AskBox key={asked.current.n} ask={ask} onClose={onClose} />;
}

function AskBox({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const [value, setValue] = useState(ask.value ?? "");
  const [choice, setChoice] = useState(ask.choices?.value ?? ask.choices?.options[0]?.value);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const empty = !!ask.label && !value.trim();
  const answer = () => {
    if (empty) return;
    onClose();
    void ask.run(ask.label ? value.trim() : "", ask.choices ? choice : undefined);
  };
  return (
    <Dialog
      type={ask.label || ask.choices ? "form" : "question"}
      help={ask.help}
      title={ask.title}
      wait={ask.wait}
      onClose={onClose}
      actions={
        <>
          <Key shortcut="Esc" autoFocus={!!(ask.safe || ask.danger) && !ask.label} onClick={onClose}>
            Cancel
          </Key>
          <Key kind={ask.danger ? "danger" : "primary"} disabled={empty} onClick={answer}>
            {ask.ok}
          </Key>
        </>
      }
    >
      {ask.note && typeof ask.note !== "function" && <p>{ask.note}</p>}
      {ask.label && (
        <label className="well ask">
          <input
            ref={input}
            value={value}
            placeholder={ask.placeholder}
            aria-label={ask.label}
            spellCheck={false}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !composing(e)) {
                e.preventDefault();
                answer();
              }
            }}
          />
          <em>{ask.label}</em>
        </label>
      )}
      {ask.choices && choice !== undefined && (
        <div className="ask-choice">
          <Select label={ask.choices.label} value={choice} options={ask.choices.options} onChange={setChoice} />
        </div>
      )}
      {typeof ask.note === "function" && (
        <p className="ask-live" aria-live="polite">
          {ask.note(value.trim(), choice)}
        </p>
      )}
    </Dialog>
  );
}
