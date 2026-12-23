// The kit's tooltip (.bar-tip): on a pointer resting on a key, or on one reached with the keyboard; Esc, a press, the
// focus leaving or the window's puts it away. Below its key, or above it where there is no room below. While it is up
// it says what its key says now. The bar uses it for its icon-only keys (barFit.ts). An app puts `tipsRef` on a part
// of its page, or of its bar, and gives an element there `data-tip` (and `data-tip-keys`), which may run over several
// lines ("\n"): a native title doesn't open from the keyboard. In the bar, such a part's tooltips are its own, folded
// or not.
import { describe } from "../commands/keys.ts";

/** On every element whose tooltips are these: the bar asks it, to leave a part's own to it. */
export const ROOT = "data-tips";

/** What a tooltip says: its words, and keys as they are shown. */
export type Tip = { name: string; keys?: string };

const TIP_MS = 500; // a pointer resting on a key

/** The tooltips of `root`'s elements that match `selector`, each saying what `read` gives for it (null: none); returns
 *  what takes them away. */
export function tips(root: HTMLElement, selector: string, read: (el: HTMLElement) => Tip | null): () => void {
  let tip: HTMLDivElement | null = null;
  let on: HTMLElement | null = null;
  let timer = 0;
  let watch: MutationObserver | null = null;
  const hide = () => {
    clearTimeout(timer);
    watch?.disconnect();
    watch = null;
    on = null;
    tip?.remove();
    tip = null;
  };
  // the tooltip's words and place, for what its key says now
  const say = (el: HTMLElement, tip: HTMLDivElement, t: Tip) => {
    tip.className = t.name.includes("\n") ? "bar-tip pb-tip-lines" : "bar-tip";
    tip.replaceChildren(t.name);
    if (t.keys) {
      const k = document.createElement("kbd");
      k.textContent = t.keys;
      tip.append(k);
    }
    const r = el.getBoundingClientRect();
    const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--page-zoom")) || 1;
    const vw = document.documentElement.clientWidth / zoom;
    const vh = document.documentElement.clientHeight / zoom;
    const w = tip.offsetWidth,
      h = tip.offsetHeight;
    const below = r.bottom / zoom + 8;
    tip.style.left = `${Math.max(8, Math.min(vw - w - 8, (r.left + r.width / 2) / zoom - w / 2))}px`;
    tip.style.top = `${below + h > vh - 4 ? r.top / zoom - h - 8 : below}px`;
  };
  const show = (el: HTMLElement) => {
    hide();
    const t = el.isConnected ? read(el) : null;
    if (!t) return;
    on = el;
    const box = document.createElement("div");
    box.setAttribute("role", "tooltip");
    document.body.append(box);
    tip = box;
    say(el, box, t);
    watch = new MutationObserver(() => {
      const next = read(el);
      if (next) say(el, box, next);
      else hide();
    });
    watch.observe(el, { attributes: true });
  };
  const key = (e: Event) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>(selector) : null;
    return el && root.contains(el) ? el : null;
  };
  const enter = (e: PointerEvent) => {
    const el = key(e);
    if (!el || el === on || e.pointerType === "touch") return;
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
  root.setAttribute(ROOT, "");
  root.addEventListener("pointerover", enter);
  root.addEventListener("pointerout", leave);
  root.addEventListener("pointerdown", hide, true);
  root.addEventListener("focusin", focus);
  root.addEventListener("focusout", hide);
  window.addEventListener("keydown", esc, true);
  window.addEventListener("blur", hide);
  return () => {
    hide();
    root.removeAttribute(ROOT);
    root.removeEventListener("pointerover", enter);
    root.removeEventListener("pointerout", leave);
    root.removeEventListener("pointerdown", hide, true);
    root.removeEventListener("focusin", focus);
    root.removeEventListener("focusout", hide);
    window.removeEventListener("keydown", esc, true);
    window.removeEventListener("blur", hide);
  };
}

const own = (el: HTMLElement): Tip | null => {
  const name = el.getAttribute("data-tip"),
    keys = el.getAttribute("data-tip-keys");
  return name ? { name, keys: keys ? describe(keys) : undefined } : null;
};

/** `<div ref={tipsRef}>`: every `data-tip` in it names itself in the kit's tooltip. */
export const tipsRef = (root: HTMLElement | null) => (root ? tips(root, "[data-tip]", own) : undefined);
