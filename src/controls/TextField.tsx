// A text that is taken when it is finished: on Enter, on leaving the field and as the field goes (a card closed by a
// press outside it, before the field hears it lost the focus). Escape gives it up, in a card that closes on Escape
// too. A text the field itself calls invalid (`required` and left empty, a `pattern` it doesn't match, half a date)
// isn't taken, and the one before shows again. Once taken, a text stays in the field until `value` changes, so a save
// that takes a moment doesn't show the old one meanwhile. A save that failed leaves it there: Enter takes it again,
// Escape shows the value.
import {
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { composing } from "./composing.ts";

type Text = { value: string; onDone: (text: string) => void };
type Own = "value" | "defaultValue" | "onChange";

/** What makes an input, or a textarea (`lines`), take its text when it is finished: TextField's, and ParamRow's. */
export function useFinishedText<E extends HTMLInputElement | HTMLTextAreaElement>(
  { value, onDone }: Text,
  {
    readOnly,
    disabled,
    required,
    lines,
  }: { readOnly?: boolean; disabled?: boolean; required?: boolean; lines?: boolean },
) {
  const field = useRef<E | null>(null);
  const [typed, setTyped] = useState<string | null>(null); // null: nothing typed, the value shows
  // the same, set at once (state lags a render): what a field that goes still takes
  const pending = useRef<string | null>(null);
  // the text taken last, over which value: it shows while that is still the value
  const [taken, setTaken] = useState<{ over: string; text: string } | null>(null);
  if (taken && taken.over !== value) setTaken(null);
  const held = taken?.over === value ? taken.text : value;

  const drop = () => {
    pending.current = null;
    setTyped(null);
  };
  // `asked` (Enter): a text taken before that the value never became goes again
  const take = (asked = false) => {
    const again = asked && held !== value;
    const now = pending.current ?? (again ? held : null);
    drop();
    if (now === null || readOnly || disabled || (required && !now.trim()) || field.current?.validity.valid === false)
      return;
    // an input shows a text without its line ends: that alone is no change
    if (!again && now === (lines ? held : held.replace(/[\r\n]/g, ""))) return;
    setTaken({ over: value, text: now });
    onDone(now);
  };
  const last = useRef(take);
  const givenUp = useRef(drop);
  useLayoutEffect(() => {
    last.current = take;
    givenUp.current = drop;
  });
  useEffect(() => () => last.current(), []);
  // A floating card closes on Escape from `document`, before the field hears the key, and the field takes its text as
  // it goes: heard on the window, ahead of that.
  const editing = typed !== null;
  useEffect(() => {
    if (!editing) return;
    const hear = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !composing(e) && e.target === field.current) givenUp.current();
    };
    window.addEventListener("keydown", hear, true);
    return () => window.removeEventListener("keydown", hear, true);
  }, [editing]);

  return {
    value: typed ?? held,
    onChange: (e: ChangeEvent<E>) => {
      if (readOnly) return;
      field.current = e.currentTarget;
      pending.current = e.currentTarget.value;
      setTyped(e.currentTarget.value);
    },
    onBlur: () => take(),
    onKeyDown: (e: KeyboardEvent<E>) => {
      if (composing(e)) return;
      // in a field of several lines, Shift+Enter still begins one
      if (e.key !== "Escape" && (e.key !== "Enter" || (lines && e.shiftKey))) return;
      if (lines) e.preventDefault();
      if (e.key === "Enter") take(true);
      else {
        drop();
        setTaken(null);
      }
      e.currentTarget.blur();
    },
  };
}

/** A text that is taken when it is finished: on Enter, on leaving the field and as the field goes. Escape gives it up.
 *  An input's other props are its own (`aria-label`, `className`, `type`, `readOnly`, `required`, `pattern`…). */
export function TextField({ value, onDone, ...input }: Text & Omit<InputHTMLAttributes<HTMLInputElement>, Own>) {
  const own = useFinishedText<HTMLInputElement>({ value, onDone }, input);
  return (
    <input
      {...input}
      value={own.value}
      onChange={own.onChange}
      onBlur={(e) => {
        own.onBlur();
        input.onBlur?.(e);
      }}
      onKeyDown={(e) => {
        own.onKeyDown(e);
        input.onKeyDown?.(e);
      }}
    />
  );
}
