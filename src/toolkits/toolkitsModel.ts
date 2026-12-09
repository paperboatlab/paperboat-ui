import type { ReactNode } from "react";

// Toolkits, pure: what a toolkit is to the kit's views (Toolkits.tsx), its repository in short, the list's headings,
// what a pill says, and the arrows in a grid of block cards.

/** A toolkit as the views draw it: the Launcher's registry (`toolkit list`, `toolkit info`), Simplicial's packages. */
export interface Toolkit {
  name: string;
  /** What it is, under its name in a list and a tag in its head: "optional", "base", "built in". */
  kind?: string;
  description?: string;
  /** Its repository's URL. */
  repo?: string;
  installed: boolean;
  /** Set while the app works on it ("installing", "updating", "removing"): the pill works. */
  busy?: string;
  /** The installed version, or the newest one the registry knows. */
  version?: string;
  licence?: string;
  /** The block types it adds. */
  blocks?: string[];
  /** The toolkit's own icon, drawn in its mark in place of the kit's (an <img> of its icon file, its own <svg>): a
   *  toolkit brings its art as it brings its blocks' plates. Not a registry icon (icons.toml): those go by name. */
  art?: ReactNode;
  /** The heading the list puts it under ("Built in", "Not installed"); toolkits in a row with the same one share it. */
  group?: string;
}

/** A repository's URL as a tag says it: no scheme, no `.git`. */
export const shortRepo = (url: string) =>
  url
    .replace(/^[a-z+]+:\/\//, "")
    .replace(/^git@([^:]+):/, "$1/")
    .replace(/\.git$/, "")
    .replace(/\/$/, "");

/** The repository's page: its URL without `.git`. */
export const repoPage = (url: string) => url.replace(/\.git$/, "");

/** The list's runs under one heading, in order: a toolkit with no group after a grouped one starts a run of its own. */
export function toolkitGroups<T extends Pick<Toolkit, "group">>(toolkits: T[]): { group?: string; toolkits: T[] }[] {
  const runs: { group?: string; toolkits: T[] }[] = [];
  for (const t of toolkits) {
    const last = runs.at(-1);
    if (last && last.group === t.group) last.toolkits.push(t);
    else runs.push({ group: t.group, toolkits: [t] });
  }
  return runs;
}

/** What the pill says: the work going on, else installed or available. */
export const toolkitState = (t: Pick<Toolkit, "installed" | "busy">) =>
  t.busy ?? (t.installed ? "installed" : "available");

export type CardBox = { left: number; top: number; right: number; bottom: number };

/** Up or down in a grid of cards (their boxes, in order): the card in the nearest row that way, nearest across; else
 *  `at` again. Left and right are the order's own. */
export function cardTowards(boxes: CardBox[], at: number, dir: "up" | "down" | "left" | "right"): number {
  if (dir === "left") return Math.max(at - 1, 0);
  if (dir === "right") return Math.min(at + 1, boxes.length - 1);
  const cur = boxes[at];
  if (!cur) return at;
  const cx = (cur.left + cur.right) / 2;
  let best: [number, number, number] | null = null;
  boxes.forEach((r, i) => {
    const dy = Math.round(dir === "down" ? r.top - cur.bottom : cur.top - r.bottom);
    const dx = Math.abs((r.left + r.right) / 2 - cx);
    if (i !== at && dy >= 0 && (!best || dy < best[0] || (dy === best[0] && dx < best[1]))) best = [dy, dx, i];
  });
  return best ? best[2] : at;
}
