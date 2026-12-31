// The field that filters a list, one for every list (paperboat-ui#1036): the search icon, words with no spelling marks
// (a name such as `omega_ref` is no misspelling), and the kit's × while there are words. Escape takes typed words out
// first, and only the next one closes what the field stands in (dialogs/dismissModel.ts). Words it opened with (F1 on a
// part puts its name there) are nobody's typing: one Escape closes.
import { type KeyboardEvent, type ReactNode, type Ref, useImperativeHandle, useRef, useState } from "react";
import { composing } from "./composing.ts";
import { RemoveKey } from "./Key.tsx";
import { Icon } from "../icons/Icon.tsx";

export function FindField({
  value,
  onChange,
  label,
  placeholder = label,
  count,
  autoFocus,
  onEnter,
  onKeyDown,
  className = "well",
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  /** What it filters: its name for a screen reader, and the hint in the empty field unless `placeholder` says more. */
  label: string;
  placeholder?: string;
  /** Said beside the words: how many match. */
  count?: ReactNode;
  autoFocus?: boolean;
  /** Enter, when no word is being composed. */
  onEnter?: () => void;
  /** The other keys, arrows that move through the list say; an Escape the field doesn't take comes here too. */
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  /** The look of the place it stands in, instead of the kit's well. */
  className?: string;
  ref?: Ref<HTMLInputElement>;
}) {
  const field = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => field.current as HTMLInputElement, []);
  // the words it opened with, until they are changed once: from then on they are the person's, whatever they read
  const [opened, setOpened] = useState<string | null>(value);
  if (opened !== null && value !== opened) setOpened(null);
  const takesEscape = opened === null && !!value;
  return (
    <label className={`pb-find ${className}`}>
      <Icon name="search" />
      <input
        ref={field}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        spellCheck={false}
        autoComplete="off"
        // biome-ignore lint/a11y/noAutofocus: a window that filters a list opens to its field
        autoFocus={autoFocus}
        data-takes-escape={takesEscape ? "true" : undefined}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // a word being composed has these keys (composing.ts)
          if (composing(e)) return;
          if (e.key === "Escape" && takesEscape) {
            e.preventDefault();
            e.stopPropagation();
            onChange("");
          } else if (e.key === "Enter" && onEnter) {
            e.preventDefault();
            onEnter();
          } else onKeyDown?.(e);
        }}
      />
      {count}
      {value && (
        <RemoveKey
          label="Clear search"
          onClick={() => {
            onChange("");
            field.current?.focus();
          }}
        />
      )}
    </label>
  );
}
