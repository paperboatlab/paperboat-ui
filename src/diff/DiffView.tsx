// The shared diff viewer (paperboat-ui#349): two texts, or a list of rows, in; the picture out. Unified or Split (one
// Segmented in its head), line numbers, and a long run of unchanged lines folded into a band you click to open in
// place. Named, it is a window's card by itself: its head is the card's head. It knows nothing of any app: what the two sides are called comes in with `labels`.
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Segmented } from "../controls/controls.tsx";
import {
  collapseSame,
  diffLines,
  diffStats,
  numberRows,
  splitItems,
  type DiffDisplayItem,
  type DiffMode,
  type DiffRow,
  type SplitDisplayItem,
} from "./diffModel.ts";

export interface DiffProps {
  /** The text before. Ignored when `rows` is given. */
  before?: string;
  /** The text after. Ignored when `rows` is given. */
  after?: string;
  /** The rows to draw instead of diffing two texts; numbered here when they come without numbers. */
  rows?: readonly DiffRow[];
  /** The view, when the app holds it; without it the view keeps its own, from `defaultMode`. */
  mode?: DiffMode;
  /** The view to start with: "unified" (default) or "split". */
  defaultMode?: DiffMode;
  /** The user chose a view. */
  onModeChange?: (mode: DiffMode) => void;
  /** Whose difference it is (a file's path), first in the head; the head then stands even with nothing changed. */
  name?: ReactNode;
  /** What the two sides are called, shown as "before → after" in the head. */
  labels?: { before?: string; after?: string };
  /** Line numbers in the margin (default true). */
  lineNumbers?: boolean;
  /** Fold long runs of unchanged lines into a band (default true). */
  collapseUnchanged?: boolean;
  /** How many unchanged lines stay visible at each end of a folded run (default 3). */
  contextLines?: number;
  /** Wrap long lines (default true); without it the rows scroll sideways. */
  wrap?: boolean;
  /** What the view says when nothing changed (default "No changes"). */
  emptyText?: string;
  className?: string;
}

const MODES: { value: DiffMode; label: string }[] = [
  { value: "unified", label: "Unified" },
  { value: "split", label: "Split" },
];

/** A band of unchanged lines folded away; a click opens it where it stands. */
function Fold({ item, onOpen }: { item: { id: string; count: number }; onOpen: (id: string) => void }) {
  return (
    <button type="button" className="pb-diff-fold" aria-expanded={false} onClick={() => onOpen(item.id)}>
      <span className="pb-diff-dots" aria-hidden="true">
        ⋯
      </span>
      <span>{item.count === 1 ? "1 unchanged line" : `${item.count} unchanged lines`}</span>
    </button>
  );
}

export function DiffView({
  before = "",
  after = "",
  rows,
  mode,
  defaultMode = "unified",
  onModeChange,
  name,
  labels,
  lineNumbers = true,
  collapseUnchanged = true,
  contextLines = 3,
  wrap = true,
  emptyText,
  className,
}: DiffProps) {
  const [own, setOwn] = useState<DiffMode>(defaultMode);
  const [open, setOpen] = useState<readonly string[]>([]);
  const view = mode ?? own;
  const choose = (next: DiffMode) => {
    if (mode === undefined) setOwn(next);
    onModeChange?.(next);
  };
  const openFold = (id: string) => setOpen((was) => (was.includes(id) ? was : [...was, id]));

  const source = useMemo(() => rows ?? diffLines(before, after), [rows, before, after]);
  const all = useMemo(() => numberRows(source), [source]);
  const stats = useMemo(() => diffStats(all), [all]);
  const at = useMemo(() => new Map(all.map((row, i) => [row, i])), [all]);
  const items = useMemo(() => {
    const folded: DiffDisplayItem[] = collapseUnchanged
      ? collapseSame(all, contextLines)
      : all.map((row, index) => ({ kind: "row", row, index }));
    const out: DiffDisplayItem[] = [];
    for (const it of folded) {
      if (it.kind === "fold" && open.includes(it.id))
        for (const row of it.rows) out.push({ kind: "row", row, index: at.get(row) ?? 0 });
      else out.push(it);
    }
    return out;
  }, [all, at, collapseUnchanged, contextLines, open]);

  const cls = ["pb-diff", className].filter(Boolean).join(" ");
  const named = name && <b className="pb-diff-name">{name}</b>;
  if (stats.added + stats.removed === 0)
    return (
      <div className={`${cls} is-empty`}>
        {named && <div className="pb-diff-head">{named}</div>}
        <p className="pb-diff-empty">{emptyText ?? "No changes"}</p>
      </div>
    );

  const text = (row: DiffRow) => (row.text === "" ? " " : row.text); // an empty line still takes a line's height
  const unified = (it: DiffDisplayItem) =>
    it.kind === "fold" ? (
      <Fold key={it.id} item={it} onOpen={openFold} />
    ) : (
      <div className={`pb-diff-row ${it.row.kind}`} key={`row-${it.index}`}>
        {lineNumbers && <span className="pb-diff-num">{it.row.a ?? ""}</span>}
        {lineNumbers && <span className="pb-diff-num">{it.row.b ?? ""}</span>}
        <span className="pb-diff-text">{text(it.row)}</span>
      </div>
    );
  const side = (row: DiffRow | undefined, num: "a" | "b") => (
    <div className={`pb-diff-cell ${row?.kind ?? "none"}`}>
      {lineNumbers && <span className="pb-diff-num">{row ? (row[num] ?? "") : ""}</span>}
      <span className="pb-diff-text">{row ? text(row) : ""}</span>
    </div>
  );
  const split = (it: SplitDisplayItem) => {
    if (it.kind === "fold") return <Fold key={it.id} item={it} onOpen={openFold} />;
    const first = it.left ?? it.right;
    return (
      <Fragment key={`pair-${first ? at.get(first) : 0}`}>
        {side(it.left, "a")}
        {side(it.right, "b")}
      </Fragment>
    );
  };
  const caption =
    labels && (labels.before || labels.after) ? `${labels.before ?? "Before"} → ${labels.after ?? "After"}` : null;

  return (
    <div className={cls}>
      <div className="pb-diff-head">
        {named}
        <Segmented size="sm" label="Diff view" options={MODES} value={view} onChange={choose} />
        {caption && <span className="pb-diff-caption">{caption}</span>}
        <span className="pb-diff-stats" title={`${stats.added} added, ${stats.removed} removed`}>
          <span className="add">+{stats.added}</span> <span className="del">-{stats.removed}</span>
        </span>
      </div>
      <div className={`pb-diff-body ${view}${lineNumbers ? "" : " no-numbers"}${wrap ? " wrap" : ""}`}>
        {view === "split" ? splitItems(items).map(split) : items.map(unified)}
      </div>
    </div>
  );
}
