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
    // its name, extra field and comment in the directory: never read past it (paperboat#618)
    if (p + 46 + nameLen + extraLen + commentLen > dir.length) bad("a damaged central directory");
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
      // a field that runs past the extra field's end: a damaged directory, as Python's zipfile says too (paperboat#618);
      // fewer than 4 bytes left over (zipalign's padding) are no field and are passed over
      if (x + 4 + len > xEnd) bad("a damaged central directory");
      if (id === 1) {
        let f = x + 4;
        const fEnd = f + len;
        if (size === MAX32 && f + 8 <= fEnd) {
          size = u64(dv, f);
          f += 8;
        }
        if (compressed === MAX32 && f + 8 <= fEnd) {
          compressed = u64(dv, f);
          f += 8;
        }
        if (offset === MAX32 && f + 8 <= fEnd) offset = u64(dv, f);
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

/** An entry's data, inflated when it is deflated. Throws a `PbrError` (`method`) for any other method or encryption. An
 * entry that gives another number of bytes than the zip says is refused (`zip`): one too many ends it at once, so what a
 * reader makes room for by the size holds. */
export async function zipEntryStream(src: PbrBytes, e: ZipEntry): Promise<ReadableStream<Uint8Array>> {
  checkMethod(e);
  const head = view(await src.read(e.offset, e.offset + 30));
  if (head.byteLength < 30 || head.getUint32(0, true) !== LOCAL) bad(`no local header for ${e.name}`);
  const start = e.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const raw = rangeStream(src, start, start + e.compressed);
  const data =
    e.method === 0
      ? raw
      : raw.pipeThrough(
          new DecompressionStream("deflate-raw") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
        );
  let n = 0;
  return data.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, to) {
        n += chunk.length;
        if (n > e.size) throw new PbrError("zip", `${e.name} is longer than the zip says`);
        to.enqueue(chunk);
      },
      flush() {
        if (n < e.size) throw new PbrError("zip", `${e.name} is shorter than the zip says`);
      },
    }),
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

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** A CRC-32 (the zip's) fed in chunks: `crc32(chunk, previous)`, starting from 0. */
export function crc32(data: Uint8Array, crc = 0): number {
  let c = ~crc >>> 0;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

/** An entry to write: its name, its size, how to open its bytes (more than once for a stored entry: the CRC is taken
 * before its header), and whether it is deflated. */
export type ZipSource = {
  name: string;
  size: number;
  deflate: boolean;
  open: () => Promise<ReadableStream<Uint8Array>>;
};

// 1980-01-01 00:00 in MS-DOS form: every entry gets it, so the same parts make the same zip (container.md 1.5)
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
const ZIP64_AT = 0xffffffff - 1024 * 1024; // a part this large (deflate may grow it a little) gets Zip64 records

/** The zip of these entries, in their order, as a stream: a stored entry with its sizes and CRC in its header, a
 * deflated one (by `CompressionStream("deflate-raw")`) with them in a data descriptor after its data; Zip64 records
 * where a size, an offset or the count passes the classic limits (on every entry with `zip64`, for a test); UTF-8
 * names (flag bit 11). */
export function writeZip(entries: readonly ZipSource[], options: { zip64?: boolean } = {}): ReadableStream<Uint8Array> {
  const force = !!options.zip64;
  const utf8 = new TextEncoder();
  const central: Uint8Array[] = [];
  let offset = 0;
  async function* chunks(): AsyncGenerator<Uint8Array> {
    for (const e of entries) {
      const name = utf8.encode(e.name);
      const big = force || e.size >= ZIP64_AT;
      const flags = 0x0800 | (e.deflate ? 0x0008 : 0);
      let crc = 0;
      if (!e.deflate) for await (const c of await e.open()) crc = crc32(c, crc);
      const start = offset;
      const local = new DataView(new ArrayBuffer(30 + name.length + (big ? 20 : 0)));
      local.setUint32(0, LOCAL, true);
      local.setUint16(4, big ? 45 : 20, true);
      local.setUint16(6, flags, true);
      local.setUint16(8, e.deflate ? 8 : 0, true);
      local.setUint16(10, DOS_TIME, true);
      local.setUint16(12, DOS_DATE, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, e.deflate ? 0 : big ? MAX32 : e.size, true);
      local.setUint32(22, e.deflate ? 0 : big ? MAX32 : e.size, true);
      local.setUint16(26, name.length, true);
      local.setUint16(28, big ? 20 : 0, true);
      new Uint8Array(local.buffer).set(name, 30);
      if (big) {
        local.setUint16(30 + name.length, 1, true);
        local.setUint16(32 + name.length, 16, true);
        if (!e.deflate) {
          local.setBigUint64(34 + name.length, BigInt(e.size), true);
          local.setBigUint64(42 + name.length, BigInt(e.size), true);
        }
      }
      yield new Uint8Array(local.buffer);
      offset += local.byteLength;
      let size = 0;
      let compressed = 0;
      let data = await e.open();
      if (e.deflate) {
        const counted = data.pipeThrough(
          new TransformStream<Uint8Array, Uint8Array>({
            transform(c, ctl) {
              crc = crc32(c, crc);
              size += c.length;
              ctl.enqueue(c);
            },
          }),
        );
        data = counted.pipeThrough(
          new CompressionStream("deflate-raw") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
        );
      }
      for await (const c of data) {
        compressed += c.length;
        if (!e.deflate) size += c.length;
        yield c;
      }
      offset += compressed;
      if (size !== e.size) throw new PbrError("io", `${e.name} changed while it was zipped`);
      if (e.deflate) {
        const d = new DataView(new ArrayBuffer(big ? 24 : 16));
        d.setUint32(0, 0x08074b50, true);
        d.setUint32(4, crc, true);
        if (big) {
          d.setBigUint64(8, BigInt(compressed), true);
          d.setBigUint64(16, BigInt(size), true);
        } else {
          d.setUint32(8, compressed, true);
          d.setUint32(12, size, true);
        }
        yield new Uint8Array(d.buffer);
        offset += d.byteLength;
      }
      central.push(centralEntry(name, flags, e.deflate ? 8 : 0, crc, compressed, size, start, force));
    }
    const dirOffset = offset;
    let dirSize = 0;
    for (const c of central) {
      yield c;
      dirSize += c.length;
    }
    const count = central.length;
    const zip64 = force || count >= 0xffff || dirOffset >= MAX32 || dirSize >= MAX32;
    if (zip64) {
      const e = new DataView(new ArrayBuffer(56 + 20));
      e.setUint32(0, EOCD64, true);
      e.setBigUint64(4, 44n, true);
      e.setUint16(12, 0x031e, true);
      e.setUint16(14, 45, true);
      e.setBigUint64(24, BigInt(count), true);
      e.setBigUint64(32, BigInt(count), true);
      e.setBigUint64(40, BigInt(dirSize), true);
      e.setBigUint64(48, BigInt(dirOffset), true);
      e.setUint32(56, LOCATOR64, true);
      e.setBigUint64(64, BigInt(dirOffset + dirSize), true);
      e.setUint32(72, 1, true);
      yield new Uint8Array(e.buffer);
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, EOCD, true);
    end.setUint16(8, zip64 ? 0xffff : count, true);
    end.setUint16(10, zip64 ? 0xffff : count, true);
    end.setUint32(12, zip64 ? MAX32 : dirSize, true);
    end.setUint32(16, zip64 ? MAX32 : dirOffset, true);
    yield new Uint8Array(end.buffer);
  }
  const it = chunks();
  return new ReadableStream({
    async pull(c) {
      const { done, value } = await it.next();
      if (done) c.close();
      else c.enqueue(value);
    },
    async cancel() {
      await it.return(undefined);
    },
  });
}

function centralEntry(
  name: Uint8Array,
  flags: number,
  method: number,
  crc: number,
  compressed: number,
  size: number,
  at: number,
  force: boolean,
) {
  const over = (x: number) => force || x >= MAX32;
  const fields = [over(size) ? size : -1, over(compressed) ? compressed : -1, over(at) ? at : -1].filter((x) => x >= 0);
  const extra = fields.length ? 4 + 8 * fields.length : 0;
  const d = new DataView(new ArrayBuffer(46 + name.length + extra));
  d.setUint32(0, CENTRAL, true);
  d.setUint16(4, 0x031e, true); // made on Unix, so the mode below is read
  d.setUint16(6, extra ? 45 : 20, true);
  d.setUint16(8, flags, true);
  d.setUint16(10, method, true);
  d.setUint16(12, DOS_TIME, true);
  d.setUint16(14, DOS_DATE, true);
  d.setUint32(16, crc, true);
  d.setUint32(20, over(compressed) ? MAX32 : compressed, true);
  d.setUint32(24, over(size) ? MAX32 : size, true);
  d.setUint16(28, name.length, true);
  d.setUint16(30, extra, true);
  d.setUint32(38, 0o100644 << 16, true); // a plain file, rw-r--r--
  d.setUint32(42, over(at) ? MAX32 : at, true);
  new Uint8Array(d.buffer).set(name, 46);
  if (extra) {
    let x = 46 + name.length;
    d.setUint16(x, 1, true);
    d.setUint16(x + 2, extra - 4, true);
    x += 4;
    for (const f of fields) {
      d.setBigUint64(x, BigInt(f), true);
      x += 8;
    }
  }
  return new Uint8Array(d.buffer);
}
