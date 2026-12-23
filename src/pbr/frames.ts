// The pbr service's columns frames (paperboat docs/pbr/api.md 1.3), how rows cross to and from it without losing a bit:
// one JSON line naming the columns and the count of rows, then each column's values, little-endian, with a bit a row
// for the missing ones. A long answer is many frames, read as they arrive; a write sends one.
import { PbrError } from "./error.ts";

/** One column of a frame: `missing` marks its missing rows with 1, when it has any. */
export type FrameColumn =
  | { id: string; type: "f64"; values: Float64Array; missing?: Uint8Array }
  | { id: string; type: "i64"; values: BigInt64Array; missing?: Uint8Array }
  | { id: string; type: "bool"; values: Uint8Array; missing?: Uint8Array };

/** One frame: `rows` rows of each column; `for` is the column a thinned frame is for. */
export type Frame = { rows: number; columns: FrameColumn[]; for?: string };

type Header = { columns: { id: string; type: FrameColumn["type"]; missing?: boolean }[]; rows: number; for?: string };

const cut = () => new PbrError("io", "the pbr service's answer was cut short");

// Every host the kit runs on is little-endian, so a column's bytes are its typed array's as they are.
function column(c: Header["columns"][number], bytes: Uint8Array, rows: number): FrameColumn {
  const size = c.type === "bool" ? rows : rows * 8;
  const own = new Uint8Array(size);
  own.set(bytes.subarray(0, size));
  const out = (
    c.type === "f64"
      ? { id: c.id, type: c.type, values: new Float64Array(own.buffer) }
      : c.type === "i64"
        ? { id: c.id, type: c.type, values: new BigInt64Array(own.buffer) }
        : { id: c.id, type: c.type, values: own }
  ) as FrameColumn;
  if (c.missing) out.missing = Uint8Array.from({ length: rows }, (_, i) => (bytes[size + (i >> 3)]! >> (i & 7)) & 1);
  return out;
}

const sizeOf = (c: Header["columns"][number], rows: number) =>
  (c.type === "bool" ? rows : rows * 8) + (c.missing ? Math.ceil(rows / 8) : 0);

/** The bytes of a stream in the pieces a frame asks for. */
class Bytes {
  #parts: Uint8Array[] = [];
  length = 0;
  push(part: Uint8Array) {
    if (part.length) this.#parts.push(part);
    this.length += part.length;
  }
  /** Where the first newline is, -1 when none has come. */
  newline(): number {
    let at = 0;
    for (const p of this.#parts) {
      const i = p.indexOf(10);
      if (i >= 0) return at + i;
      at += p.length;
    }
    return -1;
  }
  /** The first `n` bytes, taken off. */
  take(n: number): Uint8Array {
    const out = new Uint8Array(n);
    let at = 0;
    while (at < n) {
      const p = this.#parts[0]!;
      const some = Math.min(p.length, n - at);
      out.set(p.subarray(0, some), at);
      at += some;
      if (some === p.length) this.#parts.shift();
      else this.#parts[0] = p.subarray(some);
    }
    this.length -= n;
    return out;
  }
}

/** The frames of an answer's body, each as soon as all of it has come; a body that ends inside one is a `PbrError`. */
export async function* readFrames(body: ReadableStream<Uint8Array> | Uint8Array): AsyncGenerator<Frame> {
  const chunks = body instanceof Uint8Array ? [body] : body;
  const bytes = new Bytes();
  let head: Header | undefined;
  for await (const chunk of chunks as AsyncIterable<Uint8Array>) {
    bytes.push(chunk);
    for (;;) {
      if (!head) {
        const end = bytes.newline();
        if (end < 0) break;
        head = JSON.parse(new TextDecoder().decode(bytes.take(end + 1))) as Header;
      }
      const { rows } = head;
      const size = head.columns.reduce((n, c) => n + sizeOf(c, rows), 0);
      if (bytes.length < size) break;
      const columns = head.columns.map((c) => column(c, bytes.take(sizeOf(c, rows)), rows));
      yield { rows, columns, ...(head.for === undefined ? {} : { for: head.for }) };
      head = undefined;
    }
  }
  if (head || bytes.length) throw cut();
}

/** One frame of these columns, every one as long as the first. */
export function writeFrame(columns: FrameColumn[]): Uint8Array {
  const rows = columns[0]?.values.length ?? 0;
  if (columns.some((c) => c.values.length !== rows)) throw new PbrError("io", "a frame's columns are of one length");
  const head: Header = {
    columns: columns.map((c) => ({ id: c.id, type: c.type, ...(c.missing?.some((m) => m) ? { missing: true } : {}) })),
    rows,
  };
  const line = new TextEncoder().encode(`${JSON.stringify(head)}\n`);
  const out = new Uint8Array(line.length + head.columns.reduce((n, c) => n + sizeOf(c, rows), 0));
  out.set(line);
  let at = line.length;
  columns.forEach((c, k) => {
    const values = new Uint8Array(c.values.buffer, c.values.byteOffset, c.values.byteLength);
    out.set(values, at);
    const size = values.length;
    if (head.columns[k]!.missing) {
      for (let i = 0; i < rows; i++) {
        if (!c.missing![i]) continue;
        out[at + size + (i >> 3)]! |= 1 << (i & 7);
        out.fill(0, at + i * (size / rows), at + (i + 1) * (size / rows)); // a missing row's value slot holds zeros
      }
    }
    at += sizeOf(head.columns[k]!, rows);
  });
  return out;
}
