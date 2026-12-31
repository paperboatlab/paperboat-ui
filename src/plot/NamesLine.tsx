// The names of a plot's curves on one line, on a small card (a figure's legend, a Scope's names, an app's plotted
// variables): those with no room wait at its end as "and 2 more", and the tooltip says them all. Under the pointer, or
// with Tab, the line opens over the drawing with every one, scrolling where even that is too little, and going round a
// Board card's own keys (names.css). A name cut with "…" says itself whole under the pointer. The line is measured when
// what stands on it changes (`names`, `look`) and when its width does, never for a value that changes in the room it
// has.
import { type HTMLAttributes, useLayoutEffect, useRef } from "react";

export type NamesLineProps = HTMLAttributes<HTMLDivElement> & {
  /** Every name on the line, in order: what the tooltip says. */
  names: readonly string[];
  /** Whatever else changes the width of a part (a unit, a value's room, a mark): the line is measured again with it. */
  look?: string;
};

/** The line as it stands open: it then has every part, and the closed line can't be measured. */
const OPEN = ":hover, :focus-visible, :focus-within:not(:focus)";

const px = (v: string) => Number.parseFloat(v) || 0;

/** How wide `el` is laid out, in CSS pixels with their fraction. offsetWidth and clientWidth round to whole ones, and a
 *  line a fraction short cuts every name on it; a rect is scaled by the page's zoom. */
function laidWidth(el: HTMLElement) {
  const css = getComputedStyle(el);
  const sides = [css.paddingLeft, css.paddingRight, css.borderLeftWidth, css.borderRightWidth];
  return px(css.width) + (css.boxSizing === "border-box" ? 0 : sides.reduce((sum, side) => sum + px(side), 0));
}

/** What the first name needs to stand whole in, beside a Board card's keys on the open line (names.css), where
 *  something of its part can drop under it there (a Scope's value and its unit): the part without them, or the widest of
 *  them where that is wider. 0 where nothing drops. Asked while the line is measured (`data-measure`). */
function firstWidth(part: HTMLElement) {
  const gap = px(getComputedStyle(part).columnGap);
  const widths = (of: string) => [...part.querySelectorAll<HTMLElement>(of)].map(laidWidth);
  const sum = (all: number[]) => all.reduce((total, w) => total + w + gap, 0);
  const under = widths(".pb-name-extra");
  return under.length && Math.max(laidWidth(part) - sum(under) + sum(widths(".pb-names-key")), ...under);
}

/** Says which parts of `line` wait: its `.pb-name`s that have no room, and its `.pb-names-after` where not all fit after
 *  the names. Keys (`.pb-names-key`) wait always (names.css). */
function fit(line: HTMLElement, names: readonly string[]) {
  // not laid out: nothing to measure by
  if (!line.clientWidth || (line.hasAttribute("data-opens") && line.matches(OPEN))) return;
  const parts = (of: string) => [...line.querySelectorAll<HTMLElement>(`:scope > .${of}`)];
  const every = parts("pb-name"),
    after = parts("pb-names-after");
  // those that may stand: not the ones set aside
  const named = every.filter((p) => !p.classList.contains("pb-name-aside"));
  const [more] = parts("pb-names-more");
  // every part whole and in a row, for its own width
  line.setAttribute("data-measure", "");
  more!.textContent = `and ${every.length} more`;
  const widths = named.map(laidWidth),
    rest = after.map(laidWidth),
    moreWidth = laidWidth(more!);
  // of the first name, for where it stands alone and too long: its text, and what it can do without, the last first
  const text = named[0]?.querySelector<HTMLElement>(".pb-name-text");
  const extras = [...(named[0]?.querySelectorAll<HTMLElement>(".pb-name-extra") ?? [])].reverse();
  const extraWidths = extras.map(laidWidth);
  const css = getComputedStyle(line);
  // the first name's part with its text cut as far as it goes
  let least = widths[0]!;
  if (text) least -= Math.max(0, laidWidth(text) - px(getComputedStyle(text).minWidth));
  const within = named[0] ? px(getComputedStyle(named[0]).columnGap) : 0;
  const gap = px(css.columnGap),
    pad = px(css.paddingLeft) + px(css.paddingRight);
  const first = every[0] ? firstWidth(every[0]) : 0;
  const bar = line.offsetWidth - line.clientWidth;
  line.removeAttribute("data-measure");
  const wide = (of: number[]) => of.reduce((sum, w) => sum + w + gap, -gap);
  // the room all of it takes, for a row that shares its width with the line (a figure's title)
  const all = `${Math.ceil(wide([...widths, ...rest]) + pad) + 1}px`;
  const slot = line.parentElement!;
  if (slot.style.getPropertyValue("--pb-names-all") !== all) slot.style.setProperty("--pb-names-all", all);
  // on the slot too, this and the next: an app may give the line a `style` of its own
  slot.style.setProperty("--pb-names-bar", `${bar}px`);
  if (first) slot.style.setProperty("--pb-names-first", `${Math.ceil(first)}px`);
  else slot.style.removeProperty("--pb-names-first");
  // under a layout unit (1/64 px) to spare: only for what adding the fractions up loses
  const room = laidWidth(line) - pad + 0.01;
  let shown = named.length;
  if (wide(every.length > shown ? [...widths, moreWidth] : widths) > room) {
    // one name stands whatever its length, cut where it has to be
    shown = Math.min(1, named.length);
    while (shown < named.length && wide([...widths.slice(0, shown + 1), moreWidth]) <= room) shown++;
  }
  const waiting = every.length - shown;
  const stood = waiting ? [...widths.slice(0, shown), moreWidth] : widths;
  const noRoom = after.length > 0 && wide([...stood, ...rest]) > room;
  const stand = named.slice(0, shown);
  for (const p of every) p.toggleAttribute("data-waits", !stand.includes(p));
  // Where even the first name must be cut, the last thing it can do without goes first, and the ones before it as far
  // as they still don't fit: a number stands whole or not at all.
  const beside = waiting ? gap + moreWidth : 0;
  const cut = shown === 1 && widths[0]! + beside > room;
  extras.forEach((p, i) => {
    const drop = cut && (i === 0 || least + beside > room);
    p.toggleAttribute("data-waits", drop);
    if (drop) least -= extraWidths[i]! + within;
  });
  for (const p of after) p.toggleAttribute("data-waits", noRoom);
  more!.textContent = waiting ? `and ${waiting} more` : "";
  if (waiting) line.title = names.join(", ");
  else line.removeAttribute("title");
  // it opens for what waits and for its keys; Tab reaches it by a key of its own, else as a whole
  const keys = !!line.querySelector("button, a[href], input, [tabindex]");
  line.toggleAttribute("data-opens", keys || waiting > 0 || noRoom);
  if (!keys && (waiting > 0 || noRoom)) line.tabIndex = 0;
  else line.removeAttribute("tabindex");
}

/** One line of names. Its children in order: each name's part (`pb-name`; in it its text `pb-name-text`, which is cut
 *  where it must, and each `pb-name-extra`, which a cut name does without, the last first; a part that is
 *  `pb-name-aside` waits whatever the room, as for a card that draws one of its curves), what may stand after the names
 *  (`pb-names-after`) and keys shown only on the open line (`pb-names-key`, after the names or in a name's part). */
export function NamesLine({ names, look, className, children, ...rest }: NamesLineProps) {
  const line = useRef<HTMLDivElement>(null);
  const said = useRef(names);
  said.current = names;
  const all = names.join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `all` and `look` say what the line holds
  useLayoutEffect(() => fit(line.current!, said.current), [all, look]);
  // its width, and the face it is set in
  useLayoutEffect(() => {
    const el = line.current!;
    const measure = () => fit(el, said.current);
    if (typeof ResizeObserver === "undefined") return;
    // an observer reports once as it starts: only another width is news, by any fraction of a pixel
    let width = laidWidth(el);
    const sizes = new ResizeObserver(() => {
      const now = laidWidth(el);
      if (now === width) return;
      width = now;
      measure();
    });
    sizes.observe(el);
    // a cut name's title, taken as the pointer comes: cut or not is the layout's, closed or open
    const whole = (e: Event) => {
      const text = (e.target as Element).closest<HTMLElement>(".pb-name-text");
      if (!text) return;
      const parts = [...el.querySelectorAll(":scope > .pb-name")];
      const name = said.current[parts.indexOf(text.closest(".pb-name")!)];
      if (name && text.scrollWidth > text.clientWidth) text.title = name;
      else text.removeAttribute("title");
    };
    // over: also where the line opening brings another name under a still pointer
    el.addEventListener("pointerover", whole);
    el.addEventListener("pointermove", whole);
    // closed again it may be as wide as it was open, and its size says nothing
    const closed = () => requestAnimationFrame(measure);
    el.addEventListener("pointerleave", closed);
    el.addEventListener("focusout", closed);
    // a face that arrives late is wider or narrower than the one measured
    document.fonts?.addEventListener?.("loadingdone", measure);
    return () => {
      sizes.disconnect();
      el.removeEventListener("pointerover", whole);
      el.removeEventListener("pointermove", whole);
      el.removeEventListener("pointerleave", closed);
      el.removeEventListener("focusout", closed);
      document.fonts?.removeEventListener?.("loadingdone", measure);
    };
  }, []);
  return (
    <div className="pb-names-slot">
      <div {...rest} className={className ? `pb-names ${className}` : "pb-names"} ref={line}>
        {children}
        <span className="pb-names-more" aria-hidden="true" />
      </div>
    </div>
  );
}
