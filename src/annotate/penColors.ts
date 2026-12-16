// The colours the pen offers ready under its wheel: the app's accent, red, gold, teal, black and white. They are the
// `--pen-*` roles in annotate.css (kit tokens: the one place they are named), read as `#rrggbb` in the screenshot's own
// scope, its app and its theme, because a stroke keeps the colour it is picked as and not the token: the same in both
// themes, and in the saved picture.
import { colorOf } from "../controls/colorOf.ts";
import type { ReadyColor } from "../controls/ColorWheel.tsx";

/** The ready colours' names, in order, and the annotate.css role each reads. */
export const READY_ROLES: readonly (readonly [name: string, role: string])[] = [
  ["Accent", "--pen-accent"],
  ["Red", "--pen-red"],
  ["Gold", "--pen-gold"],
  ["Teal", "--pen-teal"],
  ["Black", "--pen-black"],
  ["White", "--pen-white"],
];

/** The ready colours as `app` shows them in `theme`; none in a page that has no styles to read them from. */
export function readyColors(app: string, theme: "light" | "dark"): ReadyColor[] {
  if (typeof document === "undefined") return [];
  const scope = document.createElement("div");
  scope.className = `pb-marks theme-${theme}`;
  scope.dataset.app = app;
  scope.hidden = true;
  document.body.append(scope);
  try {
    const all = READY_ROLES.map(([name, role]) => ({ name, color: colorOf(`var(${role})`, scope) }));
    return all.every((r) => r.color === all[0].color) ? [] : all;
  } finally {
    scope.remove();
  }
}
