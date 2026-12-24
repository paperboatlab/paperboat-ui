// What was chosen in an app's search, so that it can offer it again ("Lately") and put it first among rows that fit
// what is typed as well. Kept in this browser's localStorage under the app's name, a guest's in the guest's own: the
// row's id, when, and the kind of thing that was picked. It is never written in a hub and never sent anywhere.

import { readStored, writeStored } from "../settings/storage.ts";

/** One time a row was chosen. The list is in the order they came: the row before is what was done before. */
export type Use = { id: string; at: number; on?: string };

const DAY = 24 * 60 * 60 * 1000;
const HALF = 14; // days until a use counts half
const FORGOTTEN = 60; // days until it doesn't count
const KEPT = 200;

const key = (app: string) => `pb.search.${app}`;
const isUses = (v: unknown): v is Use[] =>
  Array.isArray(v) && v.every((u) => typeof u?.id === "string" && typeof u.at === "number");

/** The uses kept for an app, the oldest first. */
export const usesOf = (app: string, now = Date.now()): Use[] =>
  (readStored(key(app), isUses) ?? []).filter((u) => now - u.at < FORGOTTEN * DAY);

/** Keeps one more; read again first, as another window of the app may have written since. */
export const keepUse = (app: string, use: Use) => writeStored(key(app), [...usesOf(app, use.at), use].slice(-KEPT));

/** How much each row was used lately, by id: every use counts, half as much after 14 days; twice when it came after
 *  the same row as the next one will, and twice when the same kind of thing was picked as is now (`kind`). */
export function usedLately(uses: readonly Use[], now: number, kind?: string): Map<string, number> {
  const before = uses[uses.length - 1]?.id;
  const sum = new Map<string, number>();
  uses.forEach((u, i) => {
    const days = Math.max(0, now - u.at) / DAY;
    const after = uses[i - 1]?.id === before ? 2 : 1;
    const picked = kind !== undefined && u.on === kind ? 2 : 1;
    sum.set(u.id, (sum.get(u.id) ?? 0) + 2 ** (-days / HALF) * after * picked);
  });
  return sum;
}
