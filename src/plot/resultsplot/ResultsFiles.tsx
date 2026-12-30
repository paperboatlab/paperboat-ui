// ResultsPlot's compared files, under the plot: a chip each (its line, solid or dashed; its name; *bit-identical* when
// its tables' hashes match the first file's), a press hides or shows it, × takes it out; and Δ, the difference traces.
import type { ReactNode } from "react";
import { Key, RemoveKey } from "../../controls/Key.tsx";
import { dashOf } from "./model.ts";

export type LegendFile = { label: string; shown: boolean; identical: boolean | null; edited?: ReactNode };

export function ResultsFiles({
  files,
  onFile,
  onRemove,
  diff,
  onDiff,
}: {
  files: readonly LegendFile[];
  onFile: (i: number) => void;
  onRemove?: (i: number) => void;
  diff: boolean;
  onDiff: () => void;
}) {
  if (files.length < 2) return null;
  return (
    <div className="pb-results-files" onPointerDown={(e) => e.stopPropagation()}>
      {files.map((f, i) => (
        <span key={i} className={`pb-results-chip${f.shown ? "" : " off"}`}>
          <button
            type="button"
            aria-pressed={f.shown}
            title={f.shown ? "Hide it" : "Show it"}
            onClick={() => onFile(i)}
          >
            <svg width="16" height="4" aria-hidden>
              <line x1="0" y1="2" x2="16" y2="2" strokeDasharray={dashOf(i).join(" ") || undefined} />
            </svg>
            {f.label}
          </button>
          {f.identical && <span className="tag">bit-identical</span>}
          {f.edited}
          {i > 0 && onRemove && <RemoveKey label={`Stop comparing ${f.label}`} onClick={() => onRemove(i)} />}
        </span>
      ))}
      <Key size="sm" aria-pressed={diff} title="The difference of each compared file from the first" onClick={onDiff}>
        Δ Difference
      </Key>
    </div>
  );
}
