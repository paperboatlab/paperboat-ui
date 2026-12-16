// A CSS colour as `#rrggbb`, read where the page computes it: a token (`var(--danger)`), a `color-mix()` or a named colour
// all come out as the colour they are in the scope asked, so an element with `data-app` or `.theme-dark` gives its own.
// Browser only; the wheel itself (ColorWheel.tsx) takes and gives `#rrggbb` and never needs it.
import { BLACK } from "./colorModel.ts";

const two = (n: number) =>
  Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, "0");

/** The `#rrggbb` of a computed colour: `rgb(r, g, b)`, `rgba(…)` (the alpha is dropped) or `color(srgb r g b)`. */
export function hexOfComputed(c: string): string | null {
  const n = c.match(/[\d.]+/g)?.map(Number);
  if (!n || n.length < 3) return null;
  const k = c.startsWith("color(") ? 255 : 1;
  return `#${two(n[0] * k)}${two(n[1] * k)}${two(n[2] * k)}`;
}

/** `css` as `#rrggbb` as it computes in `scope` (default the page); black for what is no colour. */
export function colorOf(css: string, scope: Element = document.documentElement): string {
  const probe = document.createElement("i");
  probe.style.color = css;
  probe.hidden = true;
  scope.append(probe);
  try {
    return hexOfComputed(scope.ownerDocument.defaultView?.getComputedStyle(probe).color ?? "") ?? BLACK;
  } finally {
    probe.remove();
  }
}
