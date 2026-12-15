// The bar in a narrow window (option B, icons only; the owner's choice 2026-12-08, topbar-mockups): when the bar's keys
// no longer fit, measured rather than at a fixed width, the labels go and the keys show their icons only. The menus
// (File, Edit, View…) become one Menu key (MenuBar), the workspace well shows its glyph, a key's label (the app marks it
// `.bar-label`) goes. Still short of room, the wordmark goes too and the gaps tighten; the app's mark stays. Every key
// that shows only its icon then names itself in a kit tooltip, its name and its keys, never a native title. Nothing
// changes in a window wide enough for the full bar.
//
//   <header ref={useBarFit()} className="bar">…</header>
//
// An app only declares, in its markup: a key's label (`.bar-label`), a picture shown only once its part is folded
// (`.bar-icon`), and the parts that fold before the kit's icons only, in order (`data-bar-fold="1"` first, then "2"…):
// a folded part (`data-bar-folded` on it) hides its labels for a screen reader only, shows its pictures, and its keys
// name themselves in the kit's tooltip; the workspace well folded (WorkspaceWell's `barFold`) gives up its width, down to
// 72 px. Its least width, if the bar can't fit below it, is `useBarFit({ least })`.
//
// The fit is on the bar as `data-fit`, a list of the steps taken: none (the full bar), then the app's folds ("fold1",
// "fold2"…), then "icons", then "bare" (icons, no wordmark); each step keeps those before it ("fold1 icons"), so CSS
// matches one with `[data-fit~="icons"]`. It is worked out before the browser paints, from the full bar down: whenever
// the bar's width or its content changes, the bar is laid out at each step in turn and keeps the first that fits.
import { useCallback, useEffect, useRef } from "react";
import { describe } from "../commands/keys.ts";

/** The kit's steps, after an app's folds. */
export const BAR_FITS = ["icons", "bare"] as const;

/** A part of the bar in its row (not a menu or a peek hung from a key) ends past the bar's inner edge. The rects are in
 *  the window's pixels, its padding in the page's CSS px: at a CSS zoom (a browser tab at Compact or Large, scale.ts)
 *  the padding is scaled by the zoom the bar is drawn at, else Compact sees too little room and Large too much. */
function over(bar: HTMLElement): boolean {
  const s = getComputedStyle(bar);
  const r = bar.getBoundingClientRect();
  const zoom = bar.offsetWidth ? r.width / bar.offsetWidth : 1;
  const edge = r.right - (parseFloat(s.borderRightWidth) + parseFloat(s.paddingRight)) * zoom + 0.5;
  return [...bar.children].some((c) => {
    const p = getComputedStyle(c).position;
    return p !== "absolute" && p !== "fixed" && c.getBoundingClientRect().right > edge;
  });
}

const FOLD = "data-bar-fold";
const FOLDED = "data-bar-folded";

/** Lays the bar out at each step in turn, the full bar first, and keeps the first that fits (all of them if none
 *  does): the steps taken, as `data-fit` says them. The app's parts marked `data-bar-fold` fold first, in order. */
export function fitBar(bar: HTMLElement): string {
  const parts = [...bar.querySelectorAll<HTMLElement>(`[${FOLD}]`)]
    .map((el) => [el, Number(el.getAttribute(FOLD))] as const)
    .filter(([, n]) => n > 0);
  const folds = [...new Set(parts.map(([, n]) => n))].sort((a, b) => a - b);
  const all = [...folds.map((n) => `fold${n}`), ...BAR_FITS];
  let fit = "";
  for (let i = 0; i <= all.length; i++) {
    fit = all.slice(0, i).join(" ");
    if (fit) bar.dataset.fit = fit;
    else delete bar.dataset.fit;
    for (const [el, n] of parts) el.toggleAttribute(FOLDED, folds.indexOf(n) < i);
    if (!over(bar)) break;
  }
  return fit;
}

/** The bar shows its keys' icons only (the kit's steps have begun). */
export const iconsOnly = (bar: HTMLElement) => (bar.dataset.fit ?? "").split(" ").includes("icons");

/** "Files (Ctrl Shift E)" (on a Mac "Files (⌘ Shift E)") → its name and its keys; a title with no keys in brackets is
 *  all name. */
export function splitTitle(title: string): { name: string; keys?: string } {
  const m = /^(.*\S)\s*\(((?:(?:Ctrl|Cmd|Option|Alt|Shift|Esc|F\d{1,2})\b|⌘)[^()]*)\)$/.exec(title.trim());
  return m ? { name: m[1], keys: m[2] } : { name: title.trim() };
}

/** `aria-keyshortcuts` as the apps write keys: "Control+Shift+E" → "Ctrl Shift E" ("Meta+Shift+E" → "⌘ Shift E"). The
 *  first of several. Shown through `describe`, as the other keys. */
export const ariaKeys = (k: string | null | undefined) =>
  k
    ? k
        .split(/\s+/)[0]
        .split("+")
        .map((p) =>
          p === "Control"
            ? "Ctrl"
            : p === "Meta"
              ? "⌘"
              : p === "ArrowDown"
                ? "↓"
                : p.length === 1
                  ? p.toUpperCase()
                  : p,
        )
        .join(" ")
    : undefined;

const KEYS = "button, [role='button'], a[href]";
const shownKeys = (k: string | undefined) => (k ? describe(k) : undefined);
const TIP_MS = 500; // a pointer resting on a key
const STASH = "data-bar-title";
const NAMED = "data-bar-named"; // the aria-label the kit gave it from its title

/** What a key's tooltip says: `data-tip` (and `data-tip-keys`), else its title as it was (after its label, "Navigator: One
 *  page at a time", unless the title says it), else its label, else its aria-label. */
export function tipOf(el: HTMLElement): { name: string; keys?: string } | null {
  const own = el.getAttribute("data-tip");
  const title = el.getAttribute(STASH) ?? el.getAttribute("title");
  const label = el.querySelector(".bar-label")?.textContent?.trim();
  const named = (t: { name: string; keys?: string }) =>
    label && !t.name.includes(label) ? { ...t, name: `${label}: ${t.name}` } : t;
  const t = own
    ? { name: own }
    : title
      ? named(splitTitle(title))
      : label
        ? { name: label }
        : el.getAttribute("aria-label")
          ? { name: el.getAttribute("aria-label")! }
          : null;
  if (!t) return null;
  return {
    name: t.name,
    keys: shownKeys(el.getAttribute("data-tip-keys") ?? t.keys ?? ariaKeys(el.getAttribute("aria-keyshortcuts"))),
  };
}

/** A key's own words, a badge's count and its keys aside, and those out of view and of a screen reader's (`display:
 *  none`, as the workspace well's name in a fitted bar; a `.bar-label` hidden for view only still names its key). */
const words = (el: Element): string =>
  [...el.childNodes]
    .map((n) =>
      n.nodeType === Node.TEXT_NODE
        ? (n.textContent ?? "")
        : n instanceof Element &&
            !n.classList.contains("badge") &&
            n.tagName !== "KBD" &&
            (n.checkVisibility?.() ?? true)
          ? words(n)
          : "",
    )
    .join("")
    .trim();

/** In a part folded, or the whole bar showing icons only: its titles go aside, its keys name themselves in tooltips. */
const folded = (bar: HTMLElement, el: Element) => iconsOnly(bar) || !!el.closest(`[${FOLDED}]`);

/** A key that shows only its icon: no text of its own in view (a badge's count isn't a name). */
const iconOnly = (el: HTMLElement) =>
  el.hasAttribute("data-tip") ||
  ![...el.childNodes].some(function shows(n): boolean {
    if (n.nodeType === Node.TEXT_NODE) return !!n.textContent?.trim();
    if (!(n instanceof HTMLElement) || n.classList.contains("badge") || n.tagName === "KBD") return false;
    if (n.offsetParent === null && getComputedStyle(n).position !== "fixed") return false;
    if (n.getBoundingClientRect().width <= 1) return false; // visually hidden: a name for a screen reader only
    return [...n.childNodes].some(shows);
  });

/**
 * The bar's fit (`data-fit` on it) and its tooltips: the callback ref for the app's `.win > .bar`. While the bar shows
 * icons only, or a part of it is folded, a native title in it is kept aside (the kit's tooltip says it) and put back
 * when it no longer is. `least`: the app's least width, in CSS px; the window keeps it (`.win`'s min-width), the page
 * scrolling below it.
 */
export function useBarFit({ least }: { least?: number } = {}): (bar: HTMLElement | null) => void {
  const done = useRef<() => void>(() => {});
  useEffect(() => () => done.current(), []);
  return useCallback(
    (bar: HTMLElement | null) => {
      done.current();
      done.current = () => {};
      if (!bar) return;
      let width = -1;
      const win = least ? bar.closest<HTMLElement>(".win") : null;
      if (win) win.style.minWidth = `${least}px`;
      const titles = (all = false) => {
        for (const el of bar.querySelectorAll<HTMLElement>(
          `[title], [${STASH}], [${NAMED}], :is(${KEYS}):has(.bar-label)`,
        )) {
          const aside = !all && folded(bar, el);
          if (aside) {
            if (el.hasAttribute("title")) {
              el.setAttribute(STASH, el.getAttribute("title")!);
              el.removeAttribute("title");
            }
            // a key that shows only its icon now has an aria-label: its words (a label out of view, "Check"), else its
            // title's name (a key named only by its title; the well, whose name went with the fit); taken back as its
            // words show again
            const named = el.hasAttribute(NAMED);
            if (!el.matches(KEYS) || (!named && (el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby"))))
              continue;
            if (iconOnly(el)) {
              const title = el.getAttribute(STASH);
              const name = words(el) || (title ? splitTitle(title).name : "");
              if (!name) continue;
              if (el.getAttribute("aria-label") !== name) el.setAttribute("aria-label", name);
              el.setAttribute(NAMED, "");
            } else if (named) {
              el.removeAttribute("aria-label");
              el.removeAttribute(NAMED);
            }
          } else {
            if (el.hasAttribute(STASH)) {
              if (!el.hasAttribute("title")) el.setAttribute("title", el.getAttribute(STASH)!); // else set again meanwhile
              el.removeAttribute(STASH);
            }
            if (el.hasAttribute(NAMED)) {
              el.removeAttribute("aria-label");
              el.removeAttribute(NAMED);
            }
          }
        }
      };
      const refit = () => {
        fitBar(bar);
        titles();
      };
      const sized = new ResizeObserver(() => {
        if (bar.clientWidth === width) return;
        width = bar.clientWidth;
        refit();
      });
      sized.observe(bar);
      // a key that comes or goes, a name or a part's fold that changes; a title React sets again goes aside while fitted
      const changed = new MutationObserver((records) => {
        if (records.some((r) => r.type !== "attributes" || r.attributeName === FOLD)) refit();
        else titles();
      });
      changed.observe(bar, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["title", FOLD],
      });
      let live = true;
      document.fonts?.ready.then(() => live && refit());
      const tips = barTips(bar);
      done.current = () => {
        live = false;
        sized.disconnect();
        changed.disconnect();
        tips();
        titles(true);
        delete bar.dataset.fit;
        for (const el of bar.querySelectorAll(`[${FOLDED}]`)) el.removeAttribute(FOLDED);
        if (win) win.style.minWidth = "";
      };
    },
    [least],
  );
}

/** The tooltips of a bar showing icons only, or of its parts folded: its icon-only keys and those whose title is kept aside, on a pointer
 *  resting on one, or on one reached with the keyboard. */
function barTips(bar: HTMLElement): () => void {
  let tip: HTMLDivElement | null = null;
  let on: HTMLElement | null = null;
  let timer = 0;
  const hide = () => {
    clearTimeout(timer);
    on = null;
    tip?.remove();
    tip = null;
  };
  const show = (el: HTMLElement) => {
    hide();
    const t = tipOf(el);
    if (
      !t ||
      !folded(bar, el) ||
      el.getAttribute("aria-expanded") === "true" ||
      !(el.hasAttribute(STASH) || iconOnly(el))
    )
      return;
    on = el;
    tip = document.createElement("div");
    tip.className = "bar-tip";
    tip.setAttribute("role", "tooltip");
    tip.append(t.name);
    if (t.keys) {
      const k = document.createElement("kbd");
      k.textContent = t.keys;
      tip.append(k);
    }
    document.body.append(tip);
    const r = el.getBoundingClientRect();
    const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--page-zoom")) || 1;
    const vw = document.documentElement.clientWidth / zoom;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(vw - w - 8, (r.left + r.width / 2) / zoom - w / 2))}px`;
    tip.style.top = `${r.bottom / zoom + 8}px`;
  };
  const key = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>(KEYS) : null);
  const enter = (e: PointerEvent) => {
    const el = key(e);
    if (!el || el === on || !bar.contains(el) || e.pointerType === "touch") return;
    hide();
    timer = window.setTimeout(() => show(el), TIP_MS);
  };
  const leave = (e: PointerEvent) => {
    const el = key(e);
    if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) hide();
  };
  const focus = (e: FocusEvent) => {
    const el = key(e);
    if (el && el.matches(":focus-visible")) show(el);
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key === "Escape") hide();
  };
  bar.addEventListener("pointerover", enter);
  bar.addEventListener("pointerout", leave);
  bar.addEventListener("pointerdown", hide, true);
  bar.addEventListener("focusin", focus);
  bar.addEventListener("focusout", hide);
  window.addEventListener("keydown", esc, true);
  window.addEventListener("blur", hide);
  return () => {
    hide();
    bar.removeEventListener("pointerover", enter);
    bar.removeEventListener("pointerout", leave);
    bar.removeEventListener("pointerdown", hide, true);
    bar.removeEventListener("focusin", focus);
    bar.removeEventListener("focusout", hide);
    window.removeEventListener("keydown", esc, true);
    window.removeEventListener("blur", hide);
  };
}
