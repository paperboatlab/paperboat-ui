// A panel: a card with a head (its name, a short count, and for a panel that can hide its hide key at the
// right end: a bar and a chevron toward the edge it goes to). Hidden, a left or right panel becomes a slim
// bar of itself in the same place, 38 px wide, the whole bar the show target; a bottom panel keeps its head
// (its readout stays) and the key flips to point up. Hide is not close: never ×. (The Julix mockup.) Folded for want
// of room (usePanelFit) and opened again, a side panel can cover the main view (`overlay`): its slim bar keeps its
// place, the card lies over the work beside it, and a click in the main view or Esc folds it again.
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";

export function Panel({ name, showName = true, count, side, hidden = false, overlay = false, onHidden, width = 250, icon, head, tools, focus, className = "", children }: {
  name: string;
  /** The app's one main panel, the one a morph grows from and lands in (Morph.tsx; `data-focus` on any element does the same). */
  focus?: boolean;
  /** false: the view already says the name (the rail names the page), so the head opens on its count;
   *  the name still labels the panel and its slim bar. REBRAND "A name once". */
  showName?: boolean;
  count?: ReactNode;
  /** A panel that can hide toward its edge. */
  side?: "left" | "right" | "bottom";
  hidden?: boolean;
  /** A hidden left or right panel shown over the main view (usePanelFit's `overlay`): onHidden(true) folds it again. */
  overlay?: boolean;
  onHidden?: (hidden: boolean) => void;
  width?: number;
  /** Shown on the slim bar (left, right). */
  icon?: IconName;
  /** More in the head, before the count. */
  head?: ReactNode;
  /** Keys at the head's right end, before the hide key (the count then follows the name). */
  tools?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const over = overlay && hidden && (side === "left" || side === "right");
  const latest = useRef(onHidden);
  latest.current = onHidden;
  // a click in the main view (the bay, the app's main panel) folds the overlay; one in a menu, a dialog or the bar doesn't
  useEffect(() => {
    if (!over) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || box.current?.contains(t) || !t.closest?.(".bay, [data-focus]")) return;
      latest.current?.(true);
    };
    document.addEventListener("pointerdown", down, true);
    // its slim bar, clicked, hides under the card: the focus goes into the card (Esc there folds it again)
    const f = document.activeElement;
    if (!f || f === document.body || box.current?.querySelector(".panel-slim") === f) inner.current?.focus({ preventScroll: true });
    return () => document.removeEventListener("pointerdown", down, true);
  }, [over]);
  const body = (
    <>
      <div className="panel-head">
        {showName && <b>{name}</b>}
        {head}
        {count !== undefined && <small>{count}</small>}
        {tools && <span className="tools">{tools}</span>}
        {side && onHidden && (
          <button type="button" className="hide-key" aria-label={`${hidden ? "Show" : "Hide"} ${name}`} title={`${hidden ? "Show" : "Hide"} ${name}`} onClick={() => onHidden(!hidden)}>
            <Icon name={`hide-${side}`} />
          </button>
        )}
      </div>
      <div className="panel-body">{children}</div>
    </>
  );
  if (!side) return <section className={`panel${className ? ` ${className}` : ""}`} aria-label={name} data-focus={focus || undefined}>{body}</section>;
  if (side === "bottom") return <section className={`panel bottom${hidden ? " hidden" : ""}${className ? ` ${className}` : ""}`} aria-label={name} data-focus={focus || undefined}>{body}</section>;
  return (
    <section ref={box} className={`panel side${hidden ? " hidden" : ""}${over ? " overlay" : ""}${className ? ` ${className}` : ""}`} style={{ width }} aria-label={name} data-focus={focus || undefined} data-side={side}
      onKeyDown={over ? (e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); onHidden?.(true); } } : undefined}>
      <div ref={inner} className="panel-inner" style={{ width: width - 2 }} tabIndex={over ? -1 : undefined} inert={(hidden && !over) || undefined}>{body}</div>
      <button type="button" className="panel-slim" aria-label={`Show ${name}`} title={`Show ${name}`} tabIndex={hidden && !over ? 0 : -1} onClick={() => onHidden?.(false)}>
        <Icon name={side === "left" ? "show-left" : "show-right"} />
        {icon && <Icon name={icon} />}
        <span className="name">{name}</span>
        {count !== undefined && <span className="count">{count}</span>}
      </button>
    </section>
  );
}
