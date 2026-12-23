// What an empty canvas says, in its middle: its two keys, quick add and search. No button: the canvas under it takes
// the double-click. Render it over the canvas while it has nothing (canvas.css).
import { SEARCH_CHORD } from "../commands/commands.ts";
import { describe } from "../commands/keys.ts";

/** `add` is what `/` puts there: "a block", "a part". */
export function EmptyCanvas({ add = "a block" }: { add?: string }) {
  return (
    <p className="empty-canvas">
      <span>
        <kbd className="kbd">/</kbd> adds {add} · <kbd className="kbd">{describe(SEARCH_CHORD)}</kbd> finds everything
      </span>
    </p>
  );
}
