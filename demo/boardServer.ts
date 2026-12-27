// A server that keeps a folder's Boards as texts, in memory: what an app whose server isn't Node gives `textBoards`
// (@paperboatlab/ui/board, `BoardTexts`), for demo/folderBoards.tsx and the tests. It holds to the contract the type
// states: names checked, revisions, a removed file that stays gone, what a card keeps going with its file. The rest
// drives it: a change made by another page or by hand (`edit`), a file that can't be written, a server out of reach.
import { isBoardFile } from "../src/board/boardFile.js";
import type { BoardNews, BoardTexts, TextRefusal } from "../src/board/boardStore.ts";

const refusal = (message: string, status?: number, conflict?: TextRefusal["conflict"]): TextRefusal =>
  Object.assign(new Error(message), { status, conflict });

export function boardServer(first: Record<string, string> = {}, { dir = "/home/me/lab/boards", scratch = false } = {}) {
  const texts = new Map(Object.entries(first));
  const pins = new Map<string, unknown>();
  const removed = new Set<string>();
  const cant = new Map<string, string>();
  const heard = new Set<BoardNews>();
  /** Every call that changes something, in order. */
  const calls: string[] = [];
  let down = false,
    deaf = false,
    closed = false,
    slow = 0;

  // the text itself is its revision here; a real server's is a hash of it
  const revOf = (file: string) => (texts.has(file) ? `r${texts.get(file)}` : null);
  const nameOf = (text: string) => /^name = "(.*)"/m.exec(text)?.[1] ?? "";
  const changed = () => {
    if (!deaf) setTimeout(() => heard.forEach((n) => n.changed()), 5);
  };
  /** A call as the page makes it: a moment on its way, refused where a real one would be. */
  const call = async <T>(what: string, run: () => T, file?: string): Promise<T> => {
    if (slow) await new Promise((r) => setTimeout(r, slow));
    if (down) throw refusal("The server is out of reach");
    const writes = !/^(list|pin) /.test(`${what} `);
    if (writes) calls.push(what);
    if (writes && closed) throw refusal("You may only look at this hub", 403);
    if (file !== undefined && !isBoardFile(file)) throw refusal(`${file} can't be the name of a Board's file`, 400);
    return run();
  };
  const at = (file: string, rev: string | null, fresh = true) => {
    const now = revOf(file);
    if (now !== rev || (now === null && !fresh && removed.has(file)))
      throw refusal(`${file} changed since this page read it`, 409, { text: texts.get(file) ?? null, rev: now });
  };
  /** Written, or said that it can't be: the server keeps the text and tries again (`allow`). */
  const write = (file: string, text: string) => {
    texts.set(file, text);
    removed.delete(file);
    const why = cant.get(file);
    if (why) heard.forEach((n) => n.write(file, nameOf(text), why));
    changed();
  };
  const pinsOf = (file: string) => [...pins].filter(([k]) => k.startsWith(`${file}/`));

  const server: BoardTexts = {
    list: () =>
      call("list", () => ({
        files: [...texts].map(([file, text]) => ({ file, text, rev: revOf(file) as string })),
        failing: [...cant].map(([file, error]) => ({ file, error })),
        dir,
        scratch,
      })),
    put: (file, text, rev, fresh) =>
      call(
        `put ${file}`,
        () => {
          at(file, rev, fresh);
          write(file, text);
          return { rev: revOf(file) as string };
        },
        file,
      ),
    rename: (file, to, text, rev) =>
      call(
        `rename ${file} ${to}`,
        () => {
          at(file, rev);
          let next = to;
          for (let n = 2; next !== file && texts.has(next); n++) next = `${to}-${n}`;
          if (next !== file) {
            texts.delete(file);
            removed.add(file);
            for (const [k, pin] of pinsOf(file)) {
              pins.delete(k);
              pins.set(next + k.slice(file.length), pin);
            }
          }
          write(next, text);
          return { file: next, rev: revOf(next) as string };
        },
        file,
      ),
    remove: (file) =>
      call(
        `remove ${file}`,
        () => {
          if (!texts.delete(file)) throw refusal(`No Board called ${file}`, 404);
          removed.add(file);
          for (const [k] of pinsOf(file)) pins.delete(k);
          changed();
        },
        file,
      ),
    pin: (file, id) =>
      call(
        `pin ${file}/${id}`,
        () => {
          const pin = pins.get(`${file}/${id}`);
          if (pin === undefined) throw refusal(`No pinned copy for ${id}`, 404);
          return structuredClone(pin);
        },
        file,
      ),
    keepPin: (file, id, pin) =>
      call(
        `keep ${file}/${id}`,
        () => {
          pins.set(`${file}/${id}`, structuredClone(pin));
          changed();
        },
        file,
      ),
    forgetPin: (file, id) => call(`forget ${file}/${id}`, () => void pins.delete(`${file}/${id}`), file),
    listen(news) {
      heard.add(news);
      return () => void heard.delete(news);
    },
  };

  return {
    server,
    calls,
    pins,
    /** The files there now, by name. */
    files: () => Object.fromEntries(texts),
    /** A file changed by another page or by hand; null: removed. */
    edit(file: string, text: string | null) {
      if (text === null) {
        texts.delete(file);
        removed.add(file);
      } else texts.set(file, text);
      changed();
    },
    /** `file` can't be written, for `why`; null: it can again. */
    block(file: string, why: string | null) {
      if (why) cant.set(file, why);
      else if (cant.delete(file)) heard.forEach((n) => n.write(file, nameOf(texts.get(file) ?? ""), null));
    },
    /** The page can't reach it; its news don't come through; who asks may only look; a call takes `slow` ms. */
    set(now: { down?: boolean; deaf?: boolean; closed?: boolean; slow?: number }) {
      ({ down = down, deaf = deaf, closed = closed, slow = slow } = now);
    },
  };
}
export type BoardServer = ReturnType<typeof boardServer>;
