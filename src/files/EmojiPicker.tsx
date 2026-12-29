// The emoji picker a folder's Set icon… opens under its row (paperboat-ui#358): a search box, the recent ones, then the
// kit's set in its groups (emoji.ts). A click sets the icon, Esc closes, and the foot has Reset icon. Emoji only: no
// images, so nothing can go missing or need a tint in dark.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { useFocusBack } from "../dialogs/focusBack.ts";
import { EMOJI, EMOJI_GROUPS, findEmoji, type Emoji } from "./emoji.ts";
import { composing } from "../controls/composing.ts";

const RECENT = "pb-emoji-recent";
const RECENT_MAX = 16;

/** The emoji picked last on this machine, newest first. */
export function recentEmoji(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(v) ? v.filter((e): e is string => typeof e === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

/** `emoji` put first in the recent ones. */
export function rememberEmoji(emoji: string) {
  try {
    localStorage.setItem(
      RECENT,
      JSON.stringify([emoji, ...recentEmoji().filter((e) => e !== emoji)].slice(0, RECENT_MAX)),
    );
  } catch {
    // no storage: nothing is remembered
  }
}

const nameOf = new Map(EMOJI.map(([e, n]) => [e, n]));

/** ← → ↑ ↓ in the grid the focus is in: 8 to a line. */
function gridKeys(e: KeyboardEvent<HTMLDivElement>) {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
  if (!step || !(e.target instanceof HTMLButtonElement)) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(".pb-emoji-cell")];
  const to = all[all.indexOf(e.target) + step];
  if (!to) return;
  e.preventDefault();
  to.focus();
}

export function EmojiPicker({
  current,
  onPick,
  onReset,
  onClose,
  style,
  label = "Folder icon",
}: {
  /** The icon the folder has now, marked in the grid. */
  current?: string;
  onPick: (emoji: string) => void;
  /** Reset icon in the foot; without it there is none (the folder has no icon). */
  onReset?: () => void;
  onClose: () => void;
  /** Where it sits (the tree puts it under the row, `position: fixed`). */
  style?: React.CSSProperties;
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [recent] = useState(recentEmoji);
  useDismiss(box, onClose);
  useFocusBack();
  const found = useMemo(() => findEmoji(query), [query]);
  useEffect(() => box.current?.querySelector<HTMLInputElement>("input")?.focus(), []);
  const pick = (emoji: string) => {
    rememberEmoji(emoji);
    onPick(emoji);
    onClose();
  };
  const cell = (emoji: string, name = nameOf.get(emoji) ?? emoji) => (
    <button
      key={emoji}
      type="button"
      className={`pb-emoji-cell${emoji === current ? " on" : ""}`}
      aria-label={name}
      aria-pressed={emoji === current}
      title={name}
      onClick={() => pick(emoji)}
    >
      {emoji}
    </button>
  );
  const groups = (list: readonly Emoji[]) =>
    EMOJI_GROUPS.map((g) => {
      const in_ = list.filter((e) => e[2] === g);
      return (
        in_.length > 0 && (
          <section key={g} aria-label={g}>
            <h4>{g}</h4>
            <div className="pb-emoji-grid">{in_.map(([e, n]) => cell(e, n))}</div>
          </section>
        )
      );
    });
  return (
    <div
      ref={box}
      className="pb-emoji-picker"
      role="dialog"
      aria-label={label}
      style={style}
      data-own-keys
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (composing(e)) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        } else if (e.key === "Enter" && e.target instanceof HTMLInputElement && found[0]) {
          e.preventDefault();
          pick(found[0][0]);
        } else gridKeys(e);
      }}
    >
      <input
        className="pb-emoji-search"
        type="search"
        placeholder="Search emoji"
        aria-label="Search emoji"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="pb-emoji-body">
        {!query && recent.length > 0 && (
          <section aria-label="Recent">
            <h4>Recent</h4>
            <div className="pb-emoji-grid">{recent.map((e) => cell(e))}</div>
          </section>
        )}
        {found.length ? groups(found) : <p className="pb-emoji-none">No emoji named “{query}”.</p>}
      </div>
      {onReset && (
        <div className="pb-emoji-foot">
          <button
            type="button"
            className="key sm quiet"
            onClick={() => {
              onReset();
              onClose();
            }}
          >
            Reset icon
          </button>
        </div>
      )}
    </div>
  );
}
