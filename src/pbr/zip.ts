// The zip of the container's zip form (paperboat docs/pbr/container.md 1.5), read: its central directory (Zip64 too),
// and each entry's data as a stream, stored or inflated by the platform's `DecompressionStream("deflate-raw")`. Only
// the ranges it needs are read, so the zip can be a URL read by Range.
import { type PbrBytes, rangeStream } from "./bytes.ts";
import { PbrError } from "./error.ts";

/** An entry of the zip's central directory. `link` is a symbolic link (refused); `dir` a directory entry (ignored). */
export type ZipEntry = {
  name: string;
  method: number;
  flags: number;
  crc: number;
  compressed: number;
  size: number;
  offset: number;
  link: boolean;
  dir: boolean;
};

const EOCD = 0x06054b50;
const EOCD64 = 0x06064b50;
const LOCATOR64 = 0x07064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX32 = 0xffffffff;

const u64 = (v: DataView, at: number) => Number(v.getBigUint64(at, true));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const bad = (what: string): never => {
  throw new PbrError("zip", `not a zip archive: ${what}`);
};
const names = new TextDecoder("utf-8", { fatal: true });

/** Every entry of the zip's central directory, in its order. */
export async function readZipDirectory(src: PbrBytes): Promise<ZipEntry[]> {
  const tailStart = Math.max(0, src.size - (22 + 0xffff));
  const tail = await src.read(tailStart, src.size);
  const tv = view(tail);
  let at = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (tv.getUint32(i, true) === EOCD) {
      at = i;
      break;
    }
  if (at < 0) bad("no end of central directory");
  let count = tv.getUint16(at + 10, true);
  let dirSize = tv.getUint32(at + 12, true);
  let dirOffset = tv.getUint32(at + 16, true);
  if (count === 0xffff || dirSize === MAX32 || dirOffset === MAX32) {
    const loc = tailStart + at - 20;
    const lv = view(loc >= tailStart ? tail.subarray(at - 20, at) : await src.read(loc, loc + 20));
    if (lv.getUint32(0, true) !== LOCATOR64) bad("no Zip64 locator");
    const e64 = u64(lv, 8);
    const ev = view(await src.read(e64, e64 + 56));
    if (ev.getUint32(0, true) !== EOCD64) bad("no Zip64 end of central directory");
    count = u64(ev, 32);
    dirSize = u64(ev, 40);
    dirOffset = u64(ev, 48);
  }
  if (dirOffset + dirSize > src.size) bad("its directory is past its end");
  const dir = await src.read(dirOffset, dirOffset + dirSize);
  const dv = view(dir);
  const out: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > dir.length || dv.getUint32(p, true) !== CENTRAL) bad("a damaged central directory");
    const madeBy = dv.getUint16(p + 4, true);
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    let compressed = dv.getUint32(p + 20, true);
    let size = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const attrs = dv.getUint32(p + 38, true);
    let offset = dv.getUint32(p + 42, true);
    let name: string;
    try {
      name = names.decode(dir.subarray(p + 46, p + 46 + nameLen));
    } catch {
      throw new PbrError("path", `a name in the zip is not UTF-8`);
    }
    // the Zip64 extra field holds, in order, each size or offset whose classic field is at its maximum
    let x = p + 46 + nameLen;
    const xEnd = x + extraLen;
    while (x + 4 <= xEnd) {
      const id = dv.getUint16(x, true);
      const len = dv.getUint16(x + 2, true);
      if (id === 1) {
        let f = x + 4;
        if (size === MAX32) {
          size = u64(dv, f);
          f += 8;
        }
        if (compressed === MAX32) {
          compressed = u64(dv, f);
          f += 8;
        }
        if (offset === MAX32) offset = u64(dv, f);
      }
      x += 4 + len;
    }
    const unix = madeBy >> 8 === 3;
    out.push({
      name,
      method,
      flags,
      crc,
      compressed,
      size,
      offset,
      link: unix && ((attrs >>> 16) & 0o170000) === 0o120000,
      dir: name.endsWith("/"),
    });
    p = xEnd + commentLen;
  }
  return out;
}

/** An entry's data, inflated when it is deflated. Throws a `PbrError` (`method`) for any other method or encryption. */
export async function zipEntryStream(src: PbrBytes, e: ZipEntry): Promise<ReadableStream<Uint8Array>> {
  checkMethod(e);
  const head = view(await src.read(e.offset, e.offset + 30));
  if (head.byteLength < 30 || head.getUint32(0, true) !== LOCAL) bad(`no local header for ${e.name}`);
  const start = e.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const raw = rangeStream(src, start, start + e.compressed);
  if (e.method === 0) return raw;
  return raw.pipeThrough(
    new DecompressionStream("deflate-raw") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
  );
}

/** Throws a `PbrError` (`method`) for an entry neither stored nor deflated, or encrypted. */
export function checkMethod(e: ZipEntry): void {
  if (e.flags & 1) throw new PbrError("method", `${e.name} is encrypted`);
  if (e.method !== 0 && e.method !== 8)
    throw new PbrError(
      "method",
      `${e.name} is compressed by method ${e.method}: only stored (0) and deflated (8) are read`,
    );
}
