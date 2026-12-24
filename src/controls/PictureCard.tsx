// A small card in a panel for a thing with a picture: a figure of a run (Julix), a run of a model (Articula). The
// picture, its name and a second line; a press shows it in the main view. The rest is there only when the app asks for
// it: a time, a tick (several cards shown together, also with Ctrl or Shift and a click), a pin, what becomes of it
// (still running, with Stop; stopped; failed), an ×, and a drag out of the panel (to a Board). A group of cards has a
// head: its name, a time, a count, a fold, an × for all of them. What a card shows and what its keys do stay the app's.
import { useRef, type CSSProperties, type DragEvent, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { pressOf, type ItemPress } from "./itemListModel.ts";
import { Key, RemoveKey } from "./Key.tsx";
import { pickCard } from "./pictureCardModel.ts";

/** What becomes of the thing on the card. `says` stands after the second line and is never cut: how far it is ("1.2 of
 *  2 s"), when it stopped, what failed (in the danger colour). `onStop`: the Stop key of one that runs. */
export type PictureCardState = { is: "running" | "stopped" | "failed"; says?: string; onStop?: () => void };

export type PictureCardProps = {
  /** An `<img draggable={false}>` or an `<svg>`, fitted to 54 × 38 px; or a word, where there is no picture. */
  picture: ReactNode;
  /** The picture stands on paper; left out, on the black screen. */
  paper?: boolean;
  /** "Figure 2", "Run 3". */
  name: string;
  /** Under the name, in mono: where it is from, what is different in it. Cut where it is too long. */
  sub?: ReactNode;
  /** The second line wraps instead. */
  wrap?: boolean;
  /** When it was made ("14:28"), at the right end; its keys take that place while they show. */
  time?: string;
  state?: PictureCardState;
  /** The main view shows it: tinted. */
  on?: boolean;
  /** A press: `how` says whether it is this one alone, one more, or a run of them (`useCardPicks` works it out). */
  onOpen: (how: ItemPress) => void;
  /** Shows a tick on the picture, on while the card is `on`: one more card, or one less, without Ctrl. */
  onTick?: () => void;
  /** Several cards are on: the ticks of those stay in view. */
  several?: boolean;
  pinned?: boolean;
  /** Left out, a pinned card has its pin as a mark that can't be pressed (who may only look). */
  onPin?: () => void;
  /** Its ×, and Delete on the card. */
  onRemove?: () => void;
  /** Makes the card draggable. */
  onDragStart?: (e: DragEvent<HTMLButtonElement>) => void;
  /** What a press or a drag does, on hover. */
  title?: string;
  /** The keys' own words, where the kit's ("Pin Run 3", "Delete Run 3") don't say enough. */
  labels?: { tick?: string; pin?: string; stop?: string; remove?: string };
};

export function PictureCard({
  picture,
  paper,
  name,
  sub,
  wrap,
  time,
  state,
  on = false,
  onOpen,
  onTick,
  several,
  pinned,
  onPin,
  onRemove,
  onDragStart,
  title,
  labels = {},
}: PictureCardProps) {
  const running = state?.is === "running";
  const word = typeof picture === "string";
  const stops = running && !!state.onStop;
  const pins = !running && !!onPin;
  const keys = [stops, pins, pinned && !pins, onRemove].filter(Boolean).length; // the room they take
  const cls = ["pb-picture-card", (time || running) && "timed", pinned && "pinned", on && several && "ticked"];
  return (
    <div className={cls.filter(Boolean).join(" ")} style={{ "--pb-card-keys": keys } as CSSProperties}>
      <button
        type="button"
        className={`pb-picture-card-face${on ? " on" : ""}`}
        aria-pressed={on}
        aria-busy={running || undefined}
        title={title}
        onClick={(e) => onOpen(pressOf(e))}
        onKeyDown={(e) => {
          // Delete on the card (the file tree's rule: Delete, never Backspace)
          if (!onRemove || e.key !== "Delete" || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          onRemove();
        }}
        draggable={!!onDragStart}
        onDragStart={onDragStart}
      >
        <span className={`pb-picture-card-art${paper ? " paper" : ""}${word ? " word" : ""}`}>{picture}</span>
        <span className="pb-picture-card-text">
          <span className="pb-picture-card-name">
            <b>{name}</b>
            {running ? <Spinner size={12} /> : time && <time>{time}</time>}
          </span>
          {(sub || state?.says) && (
            <span className={`pb-picture-card-sub${wrap ? " wrap" : ""}`}>
              {sub && <small>{sub}</small>}
              {state?.says && (
                <small className={state.is}>
                  {sub && " · "}
                  {state.says}
                </small>
              )}
            </span>
          )}
        </span>
      </button>
      {onTick && (
        <label className="pb-picture-card-tick">
          <input type="checkbox" checked={on} onChange={onTick} aria-label={labels.tick ?? `Pick ${name}`} />
        </label>
      )}
      <span className="pb-picture-card-keys">
        {stops && (
          <Key
            size="sm"
            kind="quiet"
            round
            icon="debug-stop"
            label={labels.stop ?? `Stop ${name}`}
            onClick={state.onStop}
          />
        )}
        {pins && (
          <Key
            size="sm"
            kind="quiet"
            round
            icon="pin"
            className="pb-picture-card-pin"
            aria-pressed={!!pinned}
            label={labels.pin ?? `${pinned ? "Unpin" : "Pin"} ${name}`}
            onClick={onPin}
          />
        )}
        {pinned && !pins && (
          <span className="pb-picture-card-pin" role="img" aria-label="Pinned" title="Pinned">
            <Icon name="pin" />
          </span>
        )}
        {onRemove && <RemoveKey label={labels.remove ?? `Delete ${name}`} onClick={onRemove} />}
      </span>
    </div>
  );
}

/** Cards that belong together (a run's figures, a model's runs) under a head. */
export function PictureCardGroup({
  name,
  time,
  count,
  open = true,
  onFold,
  onRemove,
  removeLabel,
  children,
}: {
  name: string;
  /** After the name: when its run began. */
  time?: string;
  /** At the right end: "3 figures". */
  count?: string;
  /** Its cards show. */
  open?: boolean;
  /** Makes the head a key that folds the cards away and back; its × then waits for the pointer or the focus. */
  onFold?: () => void;
  /** The head's ×, and what it takes away ("Delete the figures of this run"). */
  onRemove?: () => void;
  removeLabel?: string;
  children?: ReactNode;
}) {
  return (
    <div role="group" aria-label={name}>
      <div className={`pb-picture-group${onFold ? " folds" : ""}`}>
        {onFold ? (
          <button type="button" className="pb-picture-group-fold" aria-expanded={open} onClick={onFold}>
            <Icon name={open ? "chevron-down" : "chevron-right"} />
            <b>{name}</b>
          </button>
        ) : (
          <b>{name}</b>
        )}
        {time}
        {count && <span>{count}</span>}
        {onRemove && <RemoveKey label={removeLabel ?? `Delete all of ${name}`} onClick={onRemove} />}
      </div>
      {open && children}
    </div>
  );
}

/** Which cards are picked, where several can be: what a card's `onOpen` calls, with the ids of its group as shown, its
 *  own id and `how`. Its `onTick` calls it with "toggle". The app keeps the ids (`picked`) and shows those cards. */
export function useCardPicks(picked: readonly string[], onPick: (ids: string[]) => void) {
  const anchor = useRef<string | undefined>(undefined);
  return (group: readonly string[], id: string, how: ItemPress) => {
    const next = pickCard({ group, picked, anchor: anchor.current, id, how });
    anchor.current = next.anchor;
    onPick(next.picked);
  };
}
