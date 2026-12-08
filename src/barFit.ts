// The bar in a narrow window (option B, icons only; the owner's choice 2026-12-08, topbar-mockups): when the bar's keys
// no longer fit, measured rather than at a fixed width, the labels go and the keys show their icons only. The menus
// (File, Edit, View…) become one Menu key (MenuBar), the workspace well shows its glyph, a key's label (the app marks it
// `.bar-label`) goes. Still short of room, the wordmark goes too and the gaps tighten; the app's mark stays. Every key
// that shows only its icon then names itself in a kit tooltip, its name and its keys, never a native title. Nothing
// changes in a window wide enough for the full bar.
//
//   <header ref={useBarFit()} className="bar">…</header>
//
// The fit is on the bar as `data-fit`: none (the full bar), "icons", or "bare" (icons, no wordmark). It is worked out
// before the browser paints, from the full bar down: whenever the bar's width or its content changes, the bar is laid out
// full, then with icons only, then bare, and keeps the first that fits.
import { useCallback, useEffect, useRef } from "react";

export type BarFit = "" | "icons" | "bare";
export const BAR_FITS: readonly BarFit[] = ["", "icons", "bare"];

/** A part of the bar in its row (not a menu or a peek hung from a key) ends past the bar's inner edge. */
function over(bar: HTMLElement): boolean {
  const s = getComputedStyle(bar);
  const edge = bar.getBoundingClientRect().right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight) + 0.5;
  return [...bar.children].some((c) => {
    const p = getComputedStyle(c).position;
    return p !== "absolute" && p !== "fixed" && c.getBoundingClientRect().right > edge;
  });
}

/** Lays the bar out at each fit in turn, the full bar first, and keeps the first one that fits (the last if none does). */
export function fitBar(bar: HTMLElement): BarFit {
  let fit: BarFit = "";
  for (fit of BAR_FITS) {
    if (fit) bar.dataset.fit = fit;
    else delete bar.dataset.fit;
    if (!over(bar)) break;
  }
  return fit;
}

/** "Files (Ctrl Shift E)" → its name and its keys; a title with no keys in brackets is all name. */
export function splitTitle(title: string): { name: string; keys?: string } {
  const m = /^(.*\S)\s*\(((?:Ctrl|Cmd|Alt|Shift|Esc|F\d{1,2})\b[^()]*)\)$/.exec(title.trim());
  return m ? { name: m[1], keys: m[2] } : { name: title.trim() };
}

/** `aria-keyshortcuts` as the apps write keys: "Control+Shift+E" → "Ctrl Shift E". The first of several. */
export const ariaKeys = (k: string | null | undefined) =>
  k ? k.split(/\s+/)[0].split("+").map((p) => (p === "Control" ? "Ctrl" : p === "Meta" ? "Cmd" : p === "ArrowDown" ? "↓" : p.length === 1 ? p.toUpperCase() : p)).join(" ") : undefined;

const KEYS = "button, [role='button'], a[href]";
const TIP_MS = 500;     // a pointer resting on a key
const STASH = "data-bar-title";

/** What a key's tooltip says: `data-tip` (and `data-tip-keys`), else its title as it was, else its aria-label. */
export function tipOf(el: HTMLElement): { name: string; keys?: string } | null {
  const own = el.getAttribute("data-tip");
  const title = el.getAttribute(STASH) ?? el.getAttribute("title");
  const t = own ? { name: own } : title ? splitTitle(title) : el.getAttribute("aria-label") ? { name: el.getAttribute("aria-label")! } : null;
  if (!t) return null;
  return { name: t.name, keys: el.getAttribute("data-tip-keys") ?? t.keys ?? ariaKeys(el.getAttribute("aria-keyshortcuts")) };
}

/** A key that shows only its icon: no text of its own in view (a badge's count isn't a name). */
const iconOnly = (el: HTMLElement) => el.hasAttribute("data-tip") || ![...el.childNodes].some(function shows(n): boolean {
  if (n.nodeType === Node.TEXT_NODE) return !!n.textContent?.trim();
  if (!(n instanceof HTMLElement) || n.classList.contains("badge") || n.tagName === "KBD") return false;
  if (n.offsetParent === null && getComputedStyle(n).position !== "fixed") return false;
  return [...n.childNodes].some(shows);
});

/**
 * The bar's fit (`data-fit` on it) and its tooltips: the callback ref for the app's `.win > .bar`. While the bar is
 * fitted, a native title on a key in it is kept aside (the tooltip says it) and put back when the full bar fits again.
 */
export function useBarFit(): (bar: HTMLElement | null) => void {
  const done = useRef<() => void>(() => {});
  useEffect(() => () => done.current(), []);
  return useCallback((bar: HTMLElement | null) => {
    done.current();
    done.current = () => {};
    if (!bar) return;
    let width = -1;
    let fit: BarFit = "";
    const titles = () => {
      for (const el of bar.querySelectorAll<HTMLElement>(fit ? "[title]" : `[${STASH}]`)) {
        if (fit) { el.setAttribute(STASH, el.getAttribute("title")!); el.removeAttribute("title"); }
        else { el.setAttribute("title", el.getAttribute(STASH)!); el.removeAttribute(STASH); }
      }
    };
    const refit = () => {
      fit = fitBar(bar);
      titles();
    };
    const sized = new ResizeObserver(() => {
      if (bar.clientWidth === width) return;
      width = bar.clientWidth;
      refit();
    });
    sized.observe(bar);
    // a key that comes or goes, a name that changes; a title React sets again goes aside while fitted
    const changed = new MutationObserver((records) => {
      if (records.some((r) => r.type !== "attributes")) refit();
      else if (fit) titles();
    });
    changed.observe(bar, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["title"] });
    let live = true;
    document.fonts?.ready.then(() => live && refit());
    const tips = barTips(bar);
    done.current = () => {
      live = false;
      sized.disconnect();
      changed.disconnect();
      tips();
      if (fit) { fit = ""; titles(); }
      delete bar.dataset.fit;
    };
  }, []);
}

/** The tooltips of a fitted bar's icon-only keys: on a pointer resting on one, or on one reached with the keyboard. */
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
    if (!t || !bar.dataset.fit || el.getAttribute("aria-expanded") === "true" || !iconOnly(el)) return;
    on = el;
    tip = document.createElement("div");
    tip.className = "bar-tip";
    tip.setAttribute("role", "tooltip");
    tip.append(t.name);
    if (t.keys) { const k = document.createElement("kbd"); k.textContent = t.keys; tip.append(k); }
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
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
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
