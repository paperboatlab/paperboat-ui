// ↑↓ Home End among a list's items in a plot's popovers (More's lists, "N more", Add signal), as in the kit's menus:
// round from the last to the first. From a search field over the list, ↓ and ↑ go into it and Home and End stay the
// field's. A word being written with an input method keeps its arrows (paperboat-ui#907).
import type { KeyboardEvent } from "react";
import { composing } from "../../controls/composing.ts";

const ITEMS = '.menu-item:not([aria-disabled="true"]), .key:not(.split-caret, :disabled), input[type="checkbox"]';

export function listKeys(e: KeyboardEvent<HTMLElement>) {
  if (composing(e)) return;
  const typing = e.target instanceof HTMLInputElement && e.target.type !== "checkbox";
  const keys = typing ? ["ArrowDown", "ArrowUp"] : ["ArrowDown", "ArrowUp", "Home", "End"];
  if (!keys.includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(ITEMS)];
  if (!items.length) return;
  e.preventDefault();
  e.stopPropagation();
  const i = items.indexOf(document.activeElement as HTMLElement);
  const down = e.key === "ArrowDown";
  const to =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? items.length - 1
        : i < 0
          ? down
            ? 0
            : items.length - 1
          : (i + (down ? 1 : -1) + items.length) % items.length;
  items[to].focus();
}
