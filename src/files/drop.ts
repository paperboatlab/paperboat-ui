// Files and folders dropped on the tree from outside the page (a file manager, the desktop, a picture out of a browser):
// read, given free names, written one at a time and made one step of Files' history, with its messages. The app only
// writes one file (FileTree's `drops`).
import { kitToast } from "../feedback/catalogue.ts";
import { withDetails } from "../feedback/details.ts";
import { nextToastId, type ToastNews } from "../feedback/toastModel.ts";
import { newId } from "../plainHttp.ts";
import { formatBytes } from "../values/format.ts";
import type { FileHistory, Made, Stamp } from "./history.ts";

/** Writes one dropped file as a new one at `path`: the folder's own path as the tree's entries say it, "/" and the name
 *  (a bare name at the top). `file` null: makes the folder `path`. It never writes over what is there, under that name
 *  or one the disk takes for it: it throws an error whose `reason` is "taken", and the next free name is tried. Any
 *  other error says why in words, and is shown with the file's name; where those words are a catalogue message's of the
 *  app's, its `msg` is that message's id, whose page Learn more then opens. `signal` stops it, leaving nothing half written;
 *  `sent` hears how many of the file's bytes have gone (`sendFile` tells it). It may say the path it recorded and, of a
 *  file, the stamp it left, for the Undo. */
export type DropWrite = (
  path: string,
  file: File | null,
  job: { signal: AbortSignal; sent: (bytes: number) => void },
) => Promise<{ path?: string; expect?: Stamp } | undefined | void>;

export type TreeDrops = {
  write: DropWrite;
  /** Files' history: a drop is one step of it, and its Undo moves what was added to the trash. */
  history: FileHistory;
  /** Once for a whole drop, after its last write, with the paths added at the top of it (not for each file). */
  added?: (paths: string[]) => void;
};

/** One dropped thing: a file, or a folder with what it holds (`file` null). `lost`: why it couldn't be read. */
export type Dropped = { name: string; file: File | null; kids: Dropped[]; lost?: string };

const UNREAD = "it couldn't be read";
/** A folder in a folder this deep is taken for a link that leads back on itself. */
const DEPTH = 40;

/** Sends a file as a request's body and tells how many of its bytes have gone, which `fetch` can't: what a `DropWrite`
 *  posts with. Resolves to the server's answer, whatever its status; rejects when none came, or `signal` stopped it. */
export function sendFile(
  url: string,
  file: Blob,
  job: {
    signal?: AbortSignal;
    sent?: (bytes: number) => void;
    method?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<Response> {
  const { signal, sent, method = "POST", headers = {} } = job;
  return new Promise((done, failed) => {
    const x = new XMLHttpRequest();
    const stop = () => x.abort();
    const over = () => signal?.removeEventListener("abort", stop);
    const stopped = () => new DOMException("stopped", "AbortError");
    if (signal?.aborted) return failed(stopped());
    x.open(method, url);
    for (const [name, value] of Object.entries(headers)) x.setRequestHeader(name, value);
    x.responseType = "blob";
    x.upload.onprogress = (e) => sent?.(e.loaded);
    x.onload = () => {
      over();
      const type = x.getResponseHeader("content-type");
      // these statuses take no body
      const body = x.status === 204 || x.status === 205 || x.status === 304 ? null : x.response;
      done(new Response(body, { status: x.status, headers: type ? { "content-type": type } : {} }));
    };
    x.onerror = () => {
      over();
      failed(new Error("the server didn't answer"));
    };
    x.onabort = () => {
      over();
      failed(stopped());
    };
    signal?.addEventListener("abort", stop);
    x.send(file);
  });
}

/** How large a part is: small enough for a server that holds a request whole in memory, and for its time limit. */
const PART = 8 * 1024 * 1024;

/**
 * A file to a server that takes it in parts, one request after another. Each is `url` with `id` (the upload's), `at`
 * (where the part begins) and `size` (the file's) added, the part as its body; the server answers every part 200, the
 * last one with what it says of the file, and a refusal ends it. That answer or that refusal is returned. Stopped or
 * cut off, a last request with `id` and `stop=1` has the server take the half away.
 */
export async function sendInParts(
  url: string,
  file: Blob,
  job: Parameters<typeof sendFile>[2] & { part?: number } = {},
): Promise<Response> {
  const { signal, sent, method, headers, part = PART } = job;
  const to = `${url}${url.includes("?") ? "&" : "?"}id=${newId()}&`;
  // a request of its own, not the stopped one's signal; a server that can't be told sweeps the half up itself
  const away = () => sendFile(`${to}stop=1`, new Blob(), { method, headers }).catch(() => {});
  let from = 0;
  for (;;) {
    const piece = file.slice(from, from + part);
    let answer: Response;
    try {
      answer = await sendFile(`${to}at=${from}&size=${file.size}`, piece, {
        signal,
        method,
        headers,
        sent: (bytes) => sent?.(from + bytes),
      });
    } catch (e) {
      await away();
      throw e;
    }
    // a first part that is refused left nothing behind
    if (!answer.ok && from) await away();
    from += piece.size;
    if (!answer.ok || from >= file.size) return answer;
  }
}

const asFile = (file: File): Dropped => ({ name: file.name || "file", file, kids: [] });
const lost = (name: string): Dropped => ({ name, file: null, kids: [], lost: UNREAD });

/** `plain`: the same file as the drop's item gave it, for a page whose entries can't be read (one opened as a file). */
async function walk(entry: FileSystemEntry, depth: number, plain?: File | null): Promise<Dropped> {
  const { name } = entry;
  if (entry.isFile)
    return new Promise((done) =>
      (entry as FileSystemFileEntry).file(
        (f) => done({ name, file: f, kids: [] }),
        () => done(plain ? { name, file: plain, kids: [] } : lost(name)),
      ),
    );
  if (depth >= DEPTH) return { ...lost(name), lost: "its folders go too deep" };
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const found: FileSystemEntry[] = [];
  try {
    // a browser hands a folder's entries over in batches (Chromium: 100), and an empty one ends it
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((done, failed) => reader.readEntries(done, failed));
      if (!some.length) break;
      found.push(...some);
    }
  } catch {
    return lost(name);
  }
  found.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { name, file: null, kids: await Promise.all(found.map((e) => walk(e, depth + 1))) };
}

/** What a drop holds. Ask during the drop event itself: the browser takes its items away once the event is over. */
export function droppedItems(data: DataTransfer): Promise<Dropped[]> {
  // a picture out of a page is no file of the disk: it has no entry, only its bytes
  const taken = [...(data.items ?? [])]
    .filter((i) => i.kind === "file")
    .map((i) => ({ entry: i.webkitGetAsEntry?.(), file: i.getAsFile() }));
  if (!taken.some((t) => t.entry || t.file))
    taken.push(...[...(data.files ?? [])].map((file) => ({ entry: null, file })));
  return Promise.all(
    taken.filter((t) => t.entry || t.file).map(({ entry, file }) => (entry ? walk(entry, 0, file) : asFile(file!))),
  );
}

/** `name` for the `n`th of its kind: "motor.stl", "motor 2.stl", "motor 3.stl"; a folder's number goes at its end. */
export function numbered(name: string, n: number, folder: boolean): string {
  if (n < 2) return name;
  const dot = folder ? -1 : name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)} ${n}${name.slice(dot)}` : `${name} ${n}`;
}

/** The files in what was dropped, and their bytes. */
export function sizeOf(items: readonly Dropped[]): { files: number; bytes: number } {
  let files = 0,
    bytes = 0;
  for (const d of items) {
    if (d.file) {
      files++;
      bytes += d.file.size;
    } else {
      const in_ = sizeOf(d.kids);
      files += in_.files;
      bytes += in_.bytes;
    }
  }
  return { files, bytes };
}

export type Added = Made & { folder: boolean };
export type DropDone = {
  /** What is new at the top of the drop: each file, and each folder with all it holds. */
  added: Added[];
  /** What didn't come, by its name from the top of the drop, and why; `msg`: the app's message its error names. */
  failed: { name: string; why: string; msg?: string }[];
  stopped: boolean;
};

/** Writes `items` into the folder `dir` ("" at the top), one file at a time: `taken` are the names there already. */
export async function writeDrop(
  items: readonly Dropped[],
  dir: string,
  write: DropWrite,
  job: {
    signal: AbortSignal;
    taken?: Iterable<string>;
    /** How many bytes of all have gone, and how many files are through. */
    progress?: (bytes: number, files: number) => void;
  },
): Promise<DropDone> {
  const out: DropDone = { added: [], failed: [], stopped: false };
  const { signal, progress } = job;
  let gone = 0,
    through = 0;
  // stopped is that something was left out: one stopped as its last file got there is simply added
  const left = () => {
    if (signal.aborted) out.stopped = true;
    return signal.aborted;
  };

  /** One thing under the first free name of its own that the disk takes. */
  const put = async (into: string, item: Dropped, taken: Set<string>) => {
    for (let n = 1; ; n++) {
      const name = numbered(item.name, n, !item.file);
      if (taken.has(name)) continue;
      const path = into ? `${into}/${name}` : name;
      try {
        const made = await write(path, item.file, {
          signal,
          sent: (b) => progress?.(gone + Math.min(b, item.file?.size ?? 0), through),
        });
        taken.add(name);
        return { path, made: made || {} };
      } catch (e) {
        if ((e as { reason?: string }).reason !== "taken" || n > 999) throw e;
        taken.add(name);
      }
    }
  };

  const each = async (list: readonly Dropped[], into: string, taken: Set<string>, from: string, top: boolean) => {
    for (const item of list) {
      if (left()) return;
      const named = from + item.name;
      try {
        if (item.lost) throw new Error(item.lost);
        if (item.file) {
          progress?.(gone, through);
          // a file the disk won't give says so here, by name, not as a request that failed
          await item.file
            .slice(0, 1)
            .arrayBuffer()
            .catch(() => {
              throw new Error(UNREAD);
            });
        }
        const { path, made } = await put(into, item, taken);
        // a folder's stamp is of what it holds, and this one is filled below: Undo is told nothing to compare it with
        const expect = item.file ? made.expect : undefined;
        if (top) out.added.push({ path: made.path ?? path, expect, folder: !item.file });
        if (!item.file) await each(item.kids, path, new Set(), `${named}/`, false);
      } catch (e) {
        if (left()) return;
        const { msg } = e as { msg?: string };
        out.failed.push({ name: named, why: e instanceof Error ? e.message : String(e), ...(msg ? { msg } : {}) });
      }
      if (item.file) {
        gone += item.file.size;
        through++;
      }
    }
  };

  await each(items, dir, new Set(job.taken), "", true);
  return out;
}

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const several = (n: number, folders: boolean) => `${n} ${folders ? "items" : "files"}`;

/** What the toast and the step call what was dropped or added: the one thing's name, else how many. */
export const whatOf = (items: readonly { name: string; folder: boolean }[]) =>
  items.length === 1
    ? items[0].name
    : several(
        items.length,
        items.some((i) => i.folder),
      );

/** How long a drop runs before its progress shows: a few small files are done by then. */
const SHOW_AFTER = 400;
/** The progress's words change at most this often. */
const TELL_EVERY = 250;

/** A drop on the folder `into` (its path, "" at the top, and the name a message says), from the drop event to its
 *  message: resolves to the paths added at its top. */
export async function runDrop(
  drops: TreeDrops,
  data: DataTransfer,
  into: { path: string; name: string; taken: Iterable<string> },
): Promise<string[]> {
  const { history } = drops;
  const era = history.era;
  const items = await droppedItems(data);
  // another folder or hub was opened while the drop was read: it was meant for the one that was there
  if (!items.length || history.era !== era) return [];
  const show = history.options.show;
  const where = into.name;
  const what = whatOf(items.map((d) => ({ name: d.name, folder: !d.file })));
  const total = sizeOf(items);
  const id = nextToastId();
  const stop = new AbortController();
  let shown = false,
    closed = false,
    told = 0,
    at = { bytes: 0, files: 0 };
  // the same while it is written: what is left isn't written, the app would put it in what is open now
  const unsubscribe = history.subscribe(() => {
    if (history.era !== era) stop.abort();
  });
  const tell = () => {
    if (!shown || closed || stop.signal.aborted) return;
    told = Date.now();
    const count = total.files > 1 ? `${at.files} of ${total.files} files` : "";
    const some = total.bytes ? `${formatBytes(at.bytes)} of ${formatBytes(total.bytes)}` : "";
    const news: ToastNews = {
      ...kitToast("kit.msg.adding", {
        what,
        where,
        progress: [count, some].filter(Boolean).join(" · ") || null,
      }),
      state: "working",
      actions: [
        {
          label: "Stop",
          // using a toast's key sends that toast away: what comes of it is a toast of its own
          run: () => {
            closed = true;
            stop.abort();
          },
        },
      ],
    };
    show?.({
      ...news,
      id,
      closed: () => {
        closed = true;
      },
    });
  };
  const later = setTimeout(() => {
    shown = true;
    tell();
  }, SHOW_AFTER);

  let done: DropDone;
  try {
    done = await writeDrop(items, into.path, drops.write, {
      signal: stop.signal,
      taken: into.taken,
      progress: (bytes, files) => {
        at = { bytes, files };
        if (Date.now() - told >= TELL_EVERY) tell();
      },
    });
  } finally {
    clearTimeout(later);
    unsubscribe();
  }

  const paths = done.added.map((a) => a.path);
  // the working toast becomes what came of it; with nothing added, what went wrong takes its place. One that was
  // closed, or stopped, is on its way out, and what is told on it would go with it
  let place: number | undefined = shown && !closed ? id : undefined;
  const added = { what: whatOf(done.added.map((a) => ({ name: nameOf(a.path), folder: a.folder }))), where };
  if (paths.length && history.era !== era) {
    // another folder or hub is open by now: said, but no step of its history
    show?.({ ...kitToast(done.stopped ? "kit.msg.added-stopped" : "kit.msg.added", added), id: place });
    place = undefined;
  } else if (paths.length) {
    const step = history.record({
      kind: "create",
      items: done.added.map(({ path, expect }) => ({ path, expect })),
      added,
    });
    const news = history.toast(step, place);
    show?.(done.stopped ? { ...news, ...kitToast("kit.msg.added-stopped", added) } : news);
    place = undefined;
  }
  if (done.failed.length) {
    const [first] = done.failed;
    const one = done.failed.length === 1;
    const why = one ? first.why : done.failed.map((f) => `${f.name}: ${f.why}`).join("\n");
    const failed = one ? first.name : several(done.failed.length, false);
    // Learn more is the app's own message's where it is why nothing of these came
    const own = done.failed.every((f) => f.msg === first.msg) ? first.msg : undefined;
    show?.({
      ...withDetails(why, (line) => kitToast("kit.msg.not-added", { what: failed, why: line })),
      ...(own ? { msg: own } : {}),
      id: place,
    });
  } else if (done.stopped && !paths.length) show?.({ ...kitToast("kit.msg.add-stopped", { what }), id: place });
  if (paths.length) drops.added?.(paths);
  return paths;
}

const kept = new WeakSet<Window>();
/** A file dropped anywhere else in the window doesn't leave the page (a browser opens it in the page's place): what
 *  nothing on the way took is refused, and the pointer says so. A file's own input, and what is typed into (an editor
 *  reads a dropped file itself), are left as they are. Once for a window, and for good. */
export function keepPage(win: Window = window) {
  if (kept.has(win)) return;
  kept.add(win);
  const files = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  const at = (e: Event) => {
    const t = e.target as Node | null;
    return (t && t.nodeType !== 1 ? t.parentElement : (t as Element | null)) as HTMLElement | null;
  };
  const input = (el: HTMLElement | null) => el?.tagName === "INPUT" && (el as HTMLInputElement).type === "file";
  win.addEventListener("dragover", (e) => {
    const el = at(e);
    if (!files(e) || e.defaultPrevented || input(el) || el?.isContentEditable) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = "none";
  });
  win.addEventListener("drop", (e) => {
    if (files(e) && !e.defaultPrevented && !input(at(e))) e.preventDefault();
  });
}
