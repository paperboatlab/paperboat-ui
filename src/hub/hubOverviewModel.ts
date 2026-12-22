// Pure logic and geometry for the Hub Overview cards (paperboat-ui#514): category definitions,
// SVG pie-chart slice computation, and relative path disambiguation for recent modifications.

/** Ordered file categories displayed in the Hub File types card and legend. */
export const HUB_FILE_CATEGORIES = ["notes", "models", "runs", "media", "others"] as const;

/** A single file category in the Hub overview. */
export type HubFileCategory = (typeof HUB_FILE_CATEGORIES)[number];

/** File counts keyed by HubFileCategory. */
export type HubFileTypeCounts = Record<HubFileCategory, number>;

/** A recently modified file entry passed to HubRecentModifications. */
export type HubRecentModification = {
  path: string;
  modifiedAt: Date | number | string;
  category?: HubFileCategory;
  size?: number;
  container?: string;
  onOpen?: () => void;
};

/** Display metadata for each HubFileCategory, paired with --series-1..5 tokens. */
export const HUB_FILE_CATEGORY_META: Record<HubFileCategory, { label: string; colorToken: string }> = {
  notes: { label: "Notes", colorToken: "var(--series-1)" },
  models: { label: "Models", colorToken: "var(--series-2)" },
  runs: { label: "Runs", colorToken: "var(--series-3)" },
  media: { label: "Media", colorToken: "var(--series-4)" },
  others: { label: "Others", colorToken: "var(--series-5)" },
};

/** Geometry and styling data for one non-zero slice of the File types pie chart. */
export type HubPieSlice = {
  category: HubFileCategory;
  label: string;
  count: number;
  fraction: number;
  percentage: number;
  startAngle: number;
  endAngle: number;
  largeArc: boolean;
  fullCircle: boolean;
  colorToken: string;
  path: string;
};

/** Result of computePieSlices: total file count, empty flag, and non-zero slices. */
export type HubPieResult = {
  total: number;
  empty: boolean;
  cx: number;
  cy: number;
  r: number;
  slices: HubPieSlice[];
};

const sanitizeCount = (n: number | undefined): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

const fmt = (n: number) => Number(n.toFixed(4));

/** Compute SVG pie slices for non-zero categories, handling empty hubs and 100% single-category hubs cleanly. */
export function computePieSlices(
  counts: HubFileTypeCounts,
  { cx = 50, cy = 50, r = 44 }: { cx?: number; cy?: number; r?: number } = {},
): HubPieResult {
  const entries = HUB_FILE_CATEGORIES.map((category) => ({
    category,
    count: sanitizeCount(counts[category]),
  }));
  const total = entries.reduce((sum, e) => sum + e.count, 0);
  if (total === 0) {
    return { total: 0, empty: true, cx, cy, r, slices: [] };
  }

  const nonZero = entries.filter((e) => e.count > 0);
  const slices: HubPieSlice[] = [];
  let angle = -Math.PI / 2;

  for (const { category, count } of nonZero) {
    const fraction = count / total;
    const sweep = fraction * Math.PI * 2;
    const startAngle = angle;
    const endAngle = angle + sweep;
    const meta = HUB_FILE_CATEGORY_META[category];

    if (nonZero.length === 1) {
      // A single 360-degree SVG arc has identical endpoints and collapses; represent it as two semicircles
      // plus fullCircle: true so callers can render a clean <circle> without an interior seam.
      const topY = fmt(cy - r);
      const botY = fmt(cy + r);
      const path = `M ${fmt(cx)} ${topY} A ${fmt(r)} ${fmt(r)} 0 1 1 ${fmt(cx)} ${botY} A ${fmt(r)} ${fmt(r)} 0 1 1 ${fmt(cx)} ${topY} Z`;
      slices.push({
        category,
        label: meta.label,
        count,
        fraction: 1,
        percentage: 100,
        startAngle,
        endAngle: startAngle + Math.PI * 2,
        largeArc: true,
        fullCircle: true,
        colorToken: meta.colorToken,
        path,
      });
    } else {
      const x1 = fmt(cx + r * Math.cos(startAngle));
      const y1 = fmt(cy + r * Math.sin(startAngle));
      const x2 = fmt(cx + r * Math.cos(endAngle));
      const y2 = fmt(cy + r * Math.sin(endAngle));
      const largeArc = sweep > Math.PI;
      const path = `M ${fmt(cx)} ${fmt(cy)} L ${x1} ${y1} A ${fmt(r)} ${fmt(r)} 0 ${largeArc ? 1 : 0} 1 ${x2} ${y2} Z`;
      slices.push({
        category,
        label: meta.label,
        count,
        fraction,
        percentage: fraction * 100,
        startAngle,
        endAngle,
        largeArc,
        fullCircle: false,
        colorToken: meta.colorToken,
        path,
      });
    }
    angle = endAngle;
  }

  return { total, empty: false, cx, cy, r, slices };
}

/** A recent modification entry enriched with extracted filename and disambiguated parent directory detail. */
export type DisambiguatedRecentModification<T extends HubRecentModification = HubRecentModification> = T & {
  name: string;
  detail: string;
};

function splitPosixPath(rawPath: string): { name: string; dir: string } {
  const normalized = rawPath.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
  if (!normalized) return { name: rawPath, dir: "" };
  const slash = normalized.lastIndexOf("/");
  if (slash < 0) return { name: normalized, dir: "" };
  const name = normalized.slice(slash + 1);
  const dir = slash === 0 ? "/" : normalized.slice(0, slash);
  return { name, dir };
}

// a time that is no time counts as the oldest
const timeOf = (at: HubRecentModification["modifiedAt"]): number => {
  const t = new Date(at).getTime();
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
};

/** A copy of `items`: each path once, at its latest change, the newest first (equal times keep the caller's order). */
function newestPerPath<T extends HubRecentModification>(items: readonly T[]): T[] {
  const latest = new Map<string, { item: T; at: number }>();
  for (const item of items) {
    const at = timeOf(item.modifiedAt);
    const seen = latest.get(item.path);
    if (!seen || at > seen.at) latest.set(item.path, { item, at });
  }
  return [...latest.values()].sort((a, b) => (a.at === b.at ? 0 : a.at > b.at ? -1 : 1)).map((e) => e.item);
}

/**
 * The rows of Recent modifications: `items` as a sorted copy, one per path at its latest change, newest first (the
 * caller's list is left as it was), each with its `name` (basename) and a relative parent `detail`. Files with the same
 * name in different folders get their full relative parent directory path, so identical basenames (even under
 * identically named immediate folders like `a/notes/x.md` and `b/notes/x.md`) stay distinct.
 */
export function disambiguateRecentPaths<T extends HubRecentModification>(
  items: readonly T[],
): DisambiguatedRecentModification<T>[] {
  const parsed = newestPerPath(items).map((item) => ({ item, ...splitPosixPath(item.path) }));
  const countsByName = new Map<string, number>();
  for (const entry of parsed) {
    countsByName.set(entry.name, (countsByName.get(entry.name) ?? 0) + 1);
  }
  return parsed.map(({ item, name, dir }) => {
    const duplicate = (countsByName.get(name) ?? 0) > 1;
    const detail = dir || (duplicate ? "." : "");
    return { ...item, name, detail };
  });
}
