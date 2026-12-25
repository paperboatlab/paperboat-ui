// A Board's tabs (its layout's pages, or an app's several Boards), and the switch between the Board and the view it
// takes the place of (julix#224 stage 1).
import type { ReactNode, TransitionEvent } from "react";
import { Tabs } from "../controls/controls.tsx";
import { PanelShown } from "../layout/panelShown.ts";

/** The Board's tabs, in a panel's head: the kit's Tabs. `onDragOver`: a drag passing over a tab says so at once (to
 *  show that tab, or that Board, while a card is dragged); off unless given. */
export function BoardTabs({
  tabs,
  value,
  onChange,
  onDragOver,
  label = "Board tabs",
}: {
  tabs: (string | { value: string; label: ReactNode; count?: string | number })[];
  value: string;
  onChange: (tab: string) => void;
  onDragOver?: (tab: string) => void;
  label?: string;
}) {
  return (
    <Tabs
      label={label}
      value={value}
      onChange={onChange}
      onDragOverTab={onDragOver}
      tabs={tabs.map((t) => (typeof t === "string" ? { value: t, label: t } : t))}
    />
  );
}

/** The tabs a layout shows: its own, when it has two or more. */
export const boardTabs = (layout: { tabs?: string[] } | undefined): string[] => {
  const tabs = [...new Set(layout?.tabs ?? [])];
  return tabs.length > 1 ? tabs : [];
};

/**
 * The Board in place of a view (Julix's script, Figure pane and Console), and back: both stay laid out, one over the
 * other, and the switch is a cross-fade on --glide with the leaving view shrinking to 98.5%. Only opacity and
 * transform move, so nothing is laid out again while it switches; the hidden one is inert. With reduced motion it
 * changes at once. Under the Board the view hears none of the kit's window keys (a canvas's Delete, its undo), and what
 * draws over and over stands still (usePanelShown). A run notch in either (julix#277) is told to measure again as a view lands (`pb:avoid`): measured
 * while its view was still smaller, it would stay off its bay's edge.
 */
export function BoardSwitch({
  board,
  showBoard,
  children,
  className,
}: {
  /** The Board's view. */
  board: ReactNode;
  showBoard: boolean;
  /** The view the Board takes the place of. */
  children: ReactNode;
  className?: string;
}) {
  const landed = (e: TransitionEvent) => {
    const layer = e.target as HTMLElement;
    if (layer.classList.contains("board-layer")) layer.querySelector(".bay")?.dispatchEvent(new Event("pb:avoid"));
  };
  return (
    <div
      className={`board-switch${className ? ` ${className}` : ""}`}
      data-board={showBoard || undefined}
      onTransitionEnd={landed}
    >
      <div className="board-layer board-layer-work" inert={showBoard} aria-hidden={showBoard || undefined}>
        <PanelShown shown={!showBoard}>{children}</PanelShown>
      </div>
      <div className="board-layer board-layer-board" inert={!showBoard} aria-hidden={!showBoard || undefined}>
        {board}
      </div>
    </div>
  );
}
