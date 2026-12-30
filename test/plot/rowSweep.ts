// What the pages of the plots' row sweeps share: a way to tell every row its room changed, so that a width is measured
// the moment it is set (a sweep of a thousand widths takes seconds, not a thousand frames), and what a plot's row must
// hold at every width: it is there, one signal's key and "N more" can be pressed, and "N more" says how many wait.
import { flushSync } from "react-dom";

const rows = new Set<() => void>();
const Native = window.ResizeObserver;
window.ResizeObserver = class extends Native {
  private readonly run: () => void;
  constructor(heard: ResizeObserverCallback) {
    super(heard);
    this.run = () => heard([], this);
  }
  observe(el: Element, options?: ResizeObserverOptions) {
    if (el.classList.contains("pb-plot-signals")) rows.add(this.run);
    super.observe(el, options);
  }
  disconnect() {
    rows.delete(this.run);
    super.disconnect();
  }
};

/** Every row on the page told that its room changed. */
export const remeasure = () =>
  flushSync(() => {
    for (const row of rows) row();
  });

/** What is wrong with the row of `n` signals in `box`; "" when nothing is. */
export function rowFault(box: HTMLElement, n: number): string {
  const head = box.querySelector<HTMLElement>(".pb-plothead");
  if (!head) return "no row";
  const keys = [...head.querySelectorAll<HTMLElement>(".pb-plot-signals > .pb-plot-signal")];
  if (keys.length !== n) return `${keys.length} keys of ${n}`;
  const shown = keys.filter((k) => !k.classList.contains("pb-plot-away"));
  if (!shown.length) return "no signal's key";
  const rest = head.querySelector<HTMLElement>(".pb-plot-rest");
  const hidden = n - shown.length;
  if (hidden && rest?.textContent !== `${hidden} more`) return `"${rest?.textContent}" for ${hidden}`;
  const room = head.getBoundingClientRect();
  const within: [string, HTMLElement][] = [["the first key", shown[0]]];
  if (hidden && rest) within.push(['"N more"', rest]);
  for (const [what, el] of within) {
    const r = el.getBoundingClientRect();
    // the middle of it is what a pointer finds there
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    // a px or two of rounding may stick out into the gap: the signals' box clips 4 px past its edge
    if (r.width < 24 || r.left < room.left - 4 || r.right > room.right + 4 || !at || !el.contains(at))
      return `${what} can't be pressed (${Math.round(r.left)} to ${Math.round(r.right)} of ${Math.round(room.left)} to ${Math.round(room.right)})`;
  }
  return "";
}
