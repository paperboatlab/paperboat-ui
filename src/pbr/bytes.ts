// Where a container's bytes come from: a zip read at any offset (a `Blob` or a file, or a URL by HTTP Range), or the
// folder form through a listing (an app server's, or a test's on disk). The reader asks only for the ranges it needs,
// so a file of any size is read part by part and never held whole.
import { PbrError } from "./error.ts";

/** A zip's bytes, read at any offset: `read` for a few bytes (the zip's directory, an entry's header), `stream` for an
 * entry's data. `end` is exclusive. */
export interface PbrBytes {
  readonly size: number;
  read(start: number, end: number): Promise<Uint8Array>;
  stream?(start: number, end: number): ReadableStream<Uint8Array>;
}

/** A file of the folder form, as its listing gives it: its path from the container's root with `/`, its size, and
 * whether it is a symbolic link (refused). */
export type PbrFolderEntry = { path: string; size: number; link?: boolean };

/** The folder form (container.md 1.1): its files listed, and each opened as a stream. An app gives its server's
 * listing; directories are left out of the list. */
export interface PbrFolder {
  list(): Promise<PbrFolderEntry[]>;
  open(path: string): Promise<ReadableStream<Uint8Array>>;
}

/** A `Blob` (a `File` a user picked, a download) as zip bytes. */
export function blobBytes(blob: Blob): PbrBytes {
  return {
    size: blob.size,
    read: async (start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer()),
    stream: (start, end) => blob.slice(start, end).stream(),
  };
}

/** Bytes already in memory as zip bytes. */
export function memoryBytes(data: Uint8Array): PbrBytes {
  return {
    size: data.length,
    read: async (start, end) => data.subarray(start, end),
    stream: (start, end) =>
      new ReadableStream({
        start(c) {
          if (end > start) c.enqueue(data.subarray(start, end));
          c.close();
        },
      }),
  };
}

/** A file served over HTTP, read by Range requests: its size from the first answer's `Content-Range`. A server that
 * ignores Range (a 200 for a part of the file) is refused rather than read whole. */
export async function urlBytes(url: string | URL, fetchImpl: typeof fetch = fetch): Promise<PbrBytes> {
  const get = async (start: number, end: number) => {
    const res = await fetchImpl(url, { headers: { Range: `bytes=${start}-${end - 1}` } });
    if (res.status !== 206) {
      await res.body?.cancel();
      throw new PbrError("io", `${url}: the server answered ${res.status} to a Range request, not 206`);
    }
    return res;
  };
  const first = await get(0, 1);
  const total = /\/(\d+)\s*$/.exec(first.headers.get("Content-Range") ?? "");
  await first.body?.cancel();
  if (!total) throw new PbrError("io", `${url}: no size in the server's Content-Range`);
  const size = Number(total[1]);
  return {
    size,
    read: async (start, end) =>
      end <= start ? new Uint8Array() : new Uint8Array(await (await get(start, end)).arrayBuffer()),
    stream: (start, end) => {
      if (end <= start) return new Blob([]).stream();
      let body: ReadableStream<Uint8Array> | undefined;
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      return new ReadableStream<Uint8Array>({
        async pull(c) {
          if (!reader) {
            body = (await get(start, end)).body ?? new Blob([]).stream();
            reader = body.getReader();
          }
          const { done, value } = await reader.read();
          if (done) c.close();
          else c.enqueue(value);
        },
        cancel: (why) => reader?.cancel(why),
      });
    },
  };
}

/** A stream of a range, through `stream` when the source has one, else read a mebibyte at a time. */
export function rangeStream(src: PbrBytes, start: number, end: number): ReadableStream<Uint8Array> {
  if (src.stream) return src.stream(start, end);
  let at = start;
  return new ReadableStream({
    async pull(c) {
      if (at >= end) return c.close();
      const next = Math.min(end, at + 1024 * 1024);
      c.enqueue(await src.read(at, next));
      at = next;
    },
  });
}
