// What is between a Dialog's head and its keys: it scrolls when the window is too low for it, and only then. A short one
// stays a plain part of the window, so nothing in it is clipped.
import { type KeyboardEvent, type RefObject, useLayoutEffect } from "react";

/** Marks `body` as it is laid out: `data-overflows` when it doesn't fit, `data-above` and `data-below` where something
 *  of it is out of sight (ui.css). */
export function useDialogBody(body: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = body.current;
    if (!el || typeof ResizeObserver === "undefined" || typeof MutationObserver === "undefined") return; // no layout
    const mark = () => {
      const hidden = el.scrollHeight - el.clientHeight; // 1 px of it is a rounding's, at a page zoom
      el.toggleAttribute("data-overflows", hidden > 1);
      el.toggleAttribute("data-above", hidden > 1 && el.scrollTop >= 1);
      el.toggleAttribute("data-below", hidden > 1 && hidden - el.scrollTop > 1);
    };
    const sizes = new ResizeObserver(mark);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(el);
      for (const part of el.children) sizes.observe(part);
      mark();
    };
    const parts = new MutationObserver(watch);
    parts.observe(el, { childList: true });
    el.addEventListener("scroll", mark, { passive: true });
    watch();
    return () => {
      sizes.disconnect();
      parts.disconnect();
      el.removeEventListener("scroll", mark);
    };
  }, [body]);
}

/** A key that scrolls, pressed on the head or the keys, or on the window itself: the body is not around the focus, so
 *  the browser would scroll nothing. */
export function scrollBody(e: KeyboardEvent<HTMLElement>, body: HTMLElement | null) {
  const at = e.target as Element;
  if (!body?.hasAttribute("data-overflows") || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  // not one from a float over the window (its keys come up React's tree), from the body, or from a field
  if (!e.currentTarget.contains(at) || body.contains(at) || at.closest("input, textarea, select, [contenteditable]"))
    return;
  const page = body.clientHeight * 0.875;
  const by: Record<string, number> = {
    ArrowUp: -40,
    ArrowDown: 40,
    PageUp: -page,
    PageDown: page,
    Home: -body.scrollHeight,
    End: body.scrollHeight,
    // on a key it presses it
    ...(at === e.currentTarget ? { " ": e.shiftKey ? -page : page } : {}),
  };
  if (!(e.key in by) || (e.shiftKey && e.key !== " ")) return;
  e.preventDefault();
  body.scrollBy({ top: by[e.key] });
}
