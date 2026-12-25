// The file preview's rules (FilePreview.tsx draws it): what a file is called, how it is shown, how much of it is read,
// and where the window sits. No DOM here.
import { AUDIO_EXTS, extOf, IMAGE_EXTS, VIDEO_EXTS } from "../icons/fileTypes.ts";
import type { AppEntry } from "../workspace/morph.ts";

/** A text or a flow file is read up to here; past it, the window says it is too big (the editor opens this much at once). */
export const TEXT_LIMIT = 2 * 1024 * 1024;
export const PICTURE_LIMIT = 20 * 1024 * 1024;

const KINDS: Readonly<Record<string, string>> = {
  csv: "Table",
  fmu: "Compiled model",
  html: "Web page",
  jl: "Julia code",
  json: "JSON",
  md: "Note",
  mnb: "Notebook",
  mo: "Modelica model",
  mx: "Notebook",
  pbr: "Results",
  pdf: "PDF",
  psf: "Flow",
  pss: "Subsystem",
  pst: "Station",
  py: "Python code",
  toml: "TOML",
  txt: "Text",
  zip: "Archive",
};

/** What a file is, in words, for the window's head. */
export function kindWords(path: string): string {
  const ext = extOf(path);
  if (IMAGE_EXTS.has(ext)) return "Picture";
  if (VIDEO_EXTS.has(ext)) return "Video";
  if (AUDIO_EXTS.has(ext)) return "Sound";
  return KINDS[ext] ?? "File";
}

const NOT_SHOWN = new Set(["fmu", "pbr", "pdf", "pst", "zip", ...VIDEO_EXTS, ...AUDIO_EXTS]);

/** How a file is shown: a flow drawn, a picture, or `text` (read it: bytes that are no text are not shown); `none`
 *  isn't read at all. */
export function showsAs(path: string): "flow" | "picture" | "text" | "none" {
  const ext = extOf(path);
  if (ext === "psf" || ext === "pss") return "flow";
  if (IMAGE_EXTS.has(ext)) return "picture";
  return NOT_SHOWN.has(ext) ? "none" : "text";
}

/** Notes wrap their lines; code and data don't. */
export const wraps = (path: string) => ["md", "mnb", "txt"].includes(extOf(path));

/** A file's bytes as text, or null when they are none (a NUL, or no UTF-8). */
export function asText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export type Box = { x: number; y: number; w: number; h: number };

/** The window's margin from the room's edges, at least. */
export const EDGE = 24;
const LEAST = 240;

/** 70 % of `room`, between `min` and `max`, never closer than EDGE to its edges. */
const side = (room: number, min: number, max: number) =>
  Math.max(0, Math.min(Math.min(max, Math.max(min, room * 0.7)), room - 2 * EDGE));

/**
 * Where the window sits: in the centre of the main view's free room (`room` less the file list `list` flying over one
 * of its sides), 70 % of it, 480 to 760 wide and 320 to 640 high, EDGE or more from the edges. Where the list leaves
 * too little to read in (a phone), the whole main view.
 */
export function windowBox(room: Box, list?: Box | null): Box {
  let { x, w } = room;
  if (list) {
    const left = list.x + list.w / 2 < room.x + room.w / 2;
    const free = left ? room.x + room.w - (list.x + list.w) : list.x - room.x;
    if (free - 2 * EDGE >= LEAST) {
      x = left ? list.x + list.w : room.x;
      w = free;
    }
  }
  const width = side(w, 480, 760),
    height = side(room.h, 320, 640);
  return { x: x + (w - width) / 2, y: room.y + (room.h - height) / 2, w: width, h: height };
}

/** Whether this app opens the file itself: its own manifest says so (`opens`, `views`). An app the list doesn't name
 *  (none has come yet) keeps every file. */
export function opensHere(path: string, apps: readonly AppEntry[], self: string): boolean {
  const mine = apps.find((a) => a.name === self);
  if (!mine) return true;
  const ext = extOf(path);
  return [...(mine.opens ?? []), ...(mine.views ?? [])].some((o) => o.toLowerCase() === ext);
}

/** A response's bytes, or null when there are more than `limit`: the rest is not read. */
export async function readUpTo(res: Response, limit: number): Promise<Uint8Array | null> {
  if (Number(res.headers.get("content-length")) > limit) {
    void res.body?.cancel();
    return null;
  }
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      void reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
