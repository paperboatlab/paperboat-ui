// A question about many columns has a long address, and the pbr service, like the servers in front of it, takes 8 KB of
// one and no more: client.ts asks such a question in parts, and here the parts are cut, asked and put together.
import { csvLine, parseCsv } from "./csv.ts";
import { PbrError } from "./error.ts";
import type { Frame, FrameColumn } from "./frames.ts";

/** The longest address the client asks: what is left under the service's 8 KB is for what a relay adds. */
export const LINE = 6000;
/** The parts of one question asked at a time. */
const AT_ONCE = 4;

/** `ids` in runs that each take `room` of an address at most, `cost` what an id takes; a longer id goes alone. */
export function cut(ids: readonly string[], room: number, cost: (id: string) => number): string[][] {
  const out: string[][] = [];
  let left = 0;
  for (const id of ids) {
    const n = cost(id);
    if (!out.length || n > left) {
      out.push([]);
      left = room;
    }
    out.at(-1)!.push(id);
    left -= n;
  }
  return out;
}

/** Each part's answer, a few asked at a time. The first that fails stops the others and is the one error; `signal`
 * stops them all. */
export async function inParts<P, A>(
  parts: readonly P[],
  ask: (part: P, signal: AbortSignal) => Promise<A>,
  signal?: AbortSignal,
): Promise<A[]> {
  const own = new AbortController();
  const stop = () => own.abort(signal?.reason);
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop);
  const out: A[] = [];
  let next = 0;
  const one = async () => {
    while (next < parts.length) {
      own.signal.throwIfAborted();
      const k = next++;
      out[k] = await ask(parts[k]!, own.signal);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, parts.length) }, one));
    return out;
  } catch (e) {
    own.abort();
    throw e;
  } finally {
    signal?.removeEventListener("abort", stop);
  }
}

export async function all(frames: AsyncIterable<Frame>): Promise<Frame[]> {
  const out: Frame[] = [];
  for await (const f of frames) out.push(f);
  return out;
}

export const rowsOf = (frames: readonly Frame[]) => frames.reduce((n, f) => n + f.rows, 0);

const short = () => new PbrError("io", "a part of the pbr service's answer has fewer rows than the first");

/** The first `rows` rows of the column at `i` of an answer's frames, as one. */
function column(frames: readonly Frame[], i: number, rows: number): FrameColumn {
  const first = frames[0]!.columns[i]!;
  const values = new (first.values.constructor as Float64ArrayConstructor)(rows);
  let missing: Uint8Array | undefined;
  let at = 0;
  for (const f of frames) {
    const c = f.columns[i]!;
    const n = Math.min(f.rows, rows - at);
    values.set((c.values as Float64Array).subarray(0, n), at);
    if (c.missing) (missing ??= new Uint8Array(rows)).set(c.missing.subarray(0, n), at);
    at += n;
  }
  return { id: first.id, type: first.type, values, ...(missing && { missing }) } as FrameColumn;
}

/** The answers of parts that asked for the same rows as one frame of `rows` rows, each column once (every part has
 * `t`). Rows past those, of a table that grew between two parts, are left out. */
export function sideBySide(answers: readonly (readonly Frame[])[], rows: number): Frame {
  const columns = new Map<string, FrameColumn>();
  if (!rows) return { rows, columns: [] };
  for (const frames of answers) {
    if (rowsOf(frames) < rows) throw short();
    for (const [i, c] of frames[0]!.columns.entries())
      if (!columns.has(c.id)) columns.set(c.id, column(frames, i, rows));
  }
  return { rows, columns: [...columns.values()] };
}

/** `sideBySide` of CSV answers, with the first one's rows. */
export function csvSideBySide(texts: readonly string[]): string {
  const tables = texts.map((text) => parseCsv(text));
  const rows = tables[0]!.length;
  const seen = new Set<string | null>();
  const out = Array.from({ length: rows }, () => [] as (string | null)[]);
  for (const table of tables) {
    if (table.length < rows) throw short();
    for (const [i, id] of table[0]!.entries()) {
      if (seen.has(id)) continue;
      seen.add(id);
      for (let r = 0; r < rows; r++) out[r]!.push(table[r]![i]!);
    }
  }
  return out.map(csvLine).join("");
}
