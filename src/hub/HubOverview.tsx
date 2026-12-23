// Hub Overview cards (paperboat-ui#514): a responsive 2-column grid pairing File types (SVG pie chart
// and semantic legend) with Recent modifications (the newest change of each file first, with disambiguated relative
// paths).
import { Icon } from "../icons/Icon.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { fileIconFor } from "../icons/fileTypes.ts";
import { shortWhen } from "../values/when.ts";
import {
  computePieSlices,
  disambiguateRecentPaths,
  HUB_FILE_CATEGORIES,
  HUB_FILE_CATEGORY_META,
  type HubFileTypeCounts,
  type HubRecentModification,
} from "./hubOverviewModel.ts";

/** A count of files with thousands set apart, as the kit prints numbers (`ResultsPicker`). */
const num = (n: number) => n.toLocaleString("en");

/** A card whose data is still being read: it says nothing of the hub until it knows. */
const reading = (className: string, title: string) => (
  <section className={className} aria-label={title}>
    <div className="detail-card-head">
      <b>{title}</b>
    </div>
    <div className="empty-state">
      <Spinner label="reading hub overview" />
    </div>
  </section>
);

/** Props for HubFileTypes. */
export type HubFileTypesProps = {
  /** Counts per category (`notes`, `models`, `runs`, `media`, `others`); left out while they are read. */
  counts?: HubFileTypeCounts;
  /** `"unavailable"` shows an error message instead of the chart. */
  state?: "ready" | "unavailable";
  /** Error text; when non-empty, renders the unavailable error state. */
  error?: string;
  className?: string;
};

/**
 * File types card (`.detail-card`): SVG pie chart over `--series-1`..`--series-5` and a real DOM legend
 * listing all five categories and tabular numeric counts.
 */
export function HubFileTypes({ counts, state = "ready", error, className = "" }: HubFileTypesProps) {
  const unavailable = state === "unavailable" || Boolean(error);
  const rootClass = `detail-card pb-hub-file-types${className ? ` ${className}` : ""}`;

  if (unavailable) {
    return (
      <section className={rootClass} aria-label="File types">
        <div className="detail-card-head">
          <b>File types</b>
        </div>
        <p className="detail-text failed" role="status">
          {error || "File type counts unavailable."}
        </p>
      </section>
    );
  }

  if (!counts) return reading(rootClass, "File types");
  const pie = computePieSlices(counts);
  const totalLabel = pie.total === 1 ? "1 file" : `${num(pie.total)} files`;
  const chartSummary = pie.empty
    ? "No files in this hub yet"
    : `File types: ${HUB_FILE_CATEGORIES.map((c) => `${num(counts[c] ?? 0)} ${HUB_FILE_CATEGORY_META[c].label.toLowerCase()}`).join(", ")}`;

  return (
    <section className={rootClass} aria-label="File types">
      <div className="detail-card-head">
        <b>File types</b>
        <span className="detail-count pb-hub-tabular">{totalLabel}</span>
      </div>
      <div className="pb-hub-file-types-body">
        <div className="pb-hub-pie-wrap">
          <svg className="pb-hub-pie" viewBox="0 0 100 100" role="img" aria-label={chartSummary}>
            <title>{chartSummary}</title>
            {pie.empty ? (
              <circle
                cx={pie.cx}
                cy={pie.cy}
                r={pie.r}
                fill="var(--surface-sunken)"
                stroke="var(--line)"
                strokeWidth={1.5}
              />
            ) : (
              pie.slices.map((slice) =>
                slice.fullCircle ? (
                  <circle
                    key={slice.category}
                    cx={pie.cx}
                    cy={pie.cy}
                    r={pie.r}
                    fill={slice.colorToken}
                    stroke="var(--surface-raised)"
                    strokeWidth={1.5}
                    data-category={slice.category}
                  />
                ) : (
                  <path
                    key={slice.category}
                    d={slice.path}
                    fill={slice.colorToken}
                    stroke="var(--surface-raised)"
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                    data-category={slice.category}
                  />
                ),
              )
            )}
          </svg>
          {pie.empty && <p className="pb-hub-empty-note">No files in this hub yet.</p>}
        </div>
        <ul className="pb-hub-legend">
          {HUB_FILE_CATEGORIES.map((category) => {
            const meta = HUB_FILE_CATEGORY_META[category];
            const raw = counts[category];
            const count = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
            return (
              <li
                key={category}
                className={`pb-hub-legend-item${count === 0 ? " is-zero" : ""}`}
                data-category={category}
              >
                <span className="pb-hub-legend-swatch" style={{ background: meta.colorToken }} aria-hidden="true" />
                <span className="pb-hub-legend-name">{meta.label}</span>
                <span className="pb-hub-legend-count">{num(count)}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** Props for HubRecentModifications. */
export type HubRecentModificationsProps = {
  /** Recently modified files, in any order: the card lists each path once, at its latest change, the newest first.
   *  Left out while they are read. */
  items?: readonly HubRecentModification[];
  /** `"unavailable"` shows an error message instead of the list. */
  state?: "ready" | "unavailable";
  /** Error text; when non-empty, renders the unavailable error state. */
  error?: string;
  /** Reference time for relative formatting (`shortWhen`). */
  now?: Date;
  /** Optional click handler used when an item does not supply its own `onOpen`. */
  onOpenFile?: (item: HubRecentModification) => void;
  className?: string;
};

/**
 * Recent modifications card (`.detail-card`): each file once at its latest change, the newest first (a sorted copy:
 * the caller's list is not touched), with its icon, filename, disambiguated relative path in muted mono, and
 * formatted timestamp.
 */
export function HubRecentModifications({
  items,
  state = "ready",
  error,
  now,
  onOpenFile,
  className = "",
}: HubRecentModificationsProps) {
  const unavailable = state === "unavailable" || Boolean(error);
  const rootClass = `detail-card pb-hub-recent${className ? ` ${className}` : ""}`;

  if (unavailable) {
    return (
      <section className={rootClass} aria-label="Recent modifications">
        <div className="detail-card-head">
          <b>Recent modifications</b>
        </div>
        <p className="detail-text failed" role="status">
          {error || "Recent modifications unavailable."}
        </p>
      </section>
    );
  }

  if (!items) return reading(rootClass, "Recent modifications");
  const rows = disambiguateRecentPaths(items);
  const today = now ?? new Date();

  return (
    <section className={rootClass} aria-label="Recent modifications">
      <div className="detail-card-head">
        <b>Recent modifications</b>
        {rows.length > 0 && <span className="detail-count pb-hub-tabular">{num(rows.length)}</span>}
      </div>
      {rows.length === 0 ? (
        <p className="empty-note">No recent modifications.</p>
      ) : (
        <ul className="pb-hub-recent-list">
          {rows.map((row) => {
            const { icon, tone } = fileIconFor(row.name, "file", false, row.container);
            // a change from another year is this year's style with the year added ("18 Dec 2025" beside "14 Dec")
            const year = new Date(row.modifiedAt).getFullYear();
            const dayMonth = shortWhen(row.modifiedAt, { now: today, date: "day-month" });
            const formattedWhen = year === today.getFullYear() || !dayMonth ? dayMonth : `${dayMonth} ${year}`;
            const fullWhen = shortWhen(row.modifiedAt, { now: today, date: "year", time: true });
            const spokenWhen = shortWhen(row.modifiedAt, { now: today, date: "year", time: true, word: true });
            const parsed = new Date(row.modifiedAt);
            const iso = Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
            const openHandler = row.onOpen ?? (onOpenFile ? () => onOpenFile(row) : undefined);
            const accessibleLabel = spokenWhen ? `${row.path}, modified ${spokenWhen}` : row.path;
            const inner = (
              <>
                <span className="pb-hub-recent-icon" style={{ color: `var(--file-${tone})` }} aria-hidden="true">
                  <Icon name={icon} size={16} />
                </span>
                <span className="pb-hub-recent-text">
                  <span className="pb-hub-recent-name">{row.name}</span>
                  {row.detail && <span className="pb-hub-recent-path">{row.detail}</span>}
                </span>
                {formattedWhen && (
                  <time className="pb-hub-recent-time" dateTime={iso} title={fullWhen || undefined}>
                    {formattedWhen}
                  </time>
                )}
              </>
            );
            return (
              <li key={row.path} className="pb-hub-recent-item">
                {openHandler ? (
                  <button
                    type="button"
                    className="pb-hub-recent-row is-interactive"
                    title={row.path}
                    aria-label={accessibleLabel}
                    onClick={openHandler}
                  >
                    {inner}
                  </button>
                ) : (
                  // a group, so that the label is allowed: a plain div's name may be passed over
                  // biome-ignore lint/a11y/useSemanticElements: a fieldset is for a form's controls
                  <div className="pb-hub-recent-row" role="group" title={row.path} aria-label={accessibleLabel}>
                    {inner}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Props for HubOverview. */
export type HubOverviewProps = {
  counts?: HubFileTypeCounts;
  recent?: readonly HubRecentModification[];
  fileTypesState?: "ready" | "unavailable";
  fileTypesError?: string;
  recentState?: "ready" | "unavailable";
  recentError?: string;
  state?: "ready" | "unavailable";
  error?: string;
  now?: Date;
  onOpenFile?: (item: HubRecentModification) => void;
  className?: string;
};

/**
 * Responsive 2-column Hub Overview grid pairing `HubFileTypes` (left) and `HubRecentModifications` (right),
 * stacking to a single column below 600px container width.
 */
export function HubOverview({
  counts,
  recent,
  fileTypesState,
  fileTypesError,
  recentState,
  recentError,
  state,
  error,
  now,
  onOpenFile,
  className = "",
}: HubOverviewProps) {
  return (
    <div className={`pb-hub-overview${className ? ` ${className}` : ""}`}>
      <div className="pb-hub-overview-grid">
        <HubFileTypes counts={counts} state={fileTypesState ?? state} error={fileTypesError ?? error} />
        <HubRecentModifications
          items={recent}
          state={recentState ?? state}
          error={recentError ?? error}
          now={now}
          onOpenFile={onOpenFile}
        />
      </div>
    </div>
  );
}
