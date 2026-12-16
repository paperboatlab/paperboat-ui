// The scene file, `<name>.scene.toml`: what to open in the app, what to do before the capture, and the marks.
// Marks name parts of the app (anchors, see anchor.ts) or, where nothing fits, pixels of the 1440 × 900 image.
// Moved from Shots (paperboatlab/shots src/scene.ts) as it was: the same version 1, read and written the same way,
// so a scene an app's Save writes is one `shots run` takes, and the scenes the docs keep (julix docs/shots) read here.
// No Node: reading and writing the file on disk (`readScene`, `writeScene`, `outPath`) stay with the caller.

import { parse as parseToml } from "smol-toml";
import { anchorProblems, isAnchor, PLACES, type Anchor, type Place, type Point, type Rect } from "./anchor.ts";
import { isPenColor } from "./pen.ts";

/** The apps a scene can show (whose accent its marks take), and the themes. */
export const APPS = ["paperboat", "simplicial", "articula", "julix", "malachite"] as const;
export const THEMES = ["light", "dark"] as const;
export type App = (typeof APPS)[number];
export type Theme = (typeof THEMES)[number];

export const KINDS = ["focus", "redact", "box", "arrow", "text", "number", "letter", "crop", "pen"] as const;
export type Kind = (typeof KINDS)[number];
/** The pen's three sizes. Its colour is any `#rrggbb` (`isPenColor`), kept as picked; a pen with none is the app's accent.
 *  A scene without a pen reads the same as it did; a reader that doesn't know the `pen` kind refuses the scene, naming
 *  the mark. */
export const PEN_SIZES = ["small", "medium", "large"] as const;
export type PenSize = (typeof PEN_SIZES)[number];
export { isPenColor };
export const SIDES = ["right", "left", "above", "below"] as const;
export type Side = (typeof SIDES)[number];

/** Where an arrow starts or ends: a pixel, or a part of the app (with where on it). */
export type Target = Point | (Anchor & { place?: Place; dx?: number; dy?: number });

export type Mark = {
  kind: Kind;
  n?: string | number; // number, letter, text: the marker's label
  on?: Anchor | Anchor[]; // the part (or parts) of the app the mark is on
  place?: Place;
  dx?: number;
  dy?: number;
  at?: Point;
  rect?: Rect;
  regions?: Rect[]; // or pixels
  from?: Target;
  to?: Target;
  via?: Point[];
  points?: Point[];
  elbow?: "h" | "v";
  head?: boolean;
  smooth?: boolean; // arrow: drawn by hand, the pen's curve through its points (a reader without it draws the step wire)
  side?: Side;
  text?: string;
  meta?: string;
  width?: number; // text: the callout's width, when resized (a reader without it lays it out by its words)
  area?: boolean;
  ring?: boolean;
  mode?: "well" | "glass";
  style?: "active" | "tint";
  legend?: string;
  ref?: string;
  color?: string; // pen: #rrggbb
  size?: PenSize; // pen
};

export type Step = {
  click?: Anchor;
  dblclick?: Anchor;
  hover?: Anchor;
  scroll?: Anchor;
  press?: string;
  type?: string;
  wait?: Anchor;
  sleep?: number;
  eval?: string;
};
export const STEP_KEYS = ["click", "dblclick", "hover", "scroll", "press", "type", "wait", "sleep", "eval"] as const;

export type Open = {
  url?: string; // an app already running
  launch?: string; // or start one: the app's command (SHOTS_<APP> or <app> on PATH) on a free port
  folder?: string; // the folder it opens (copied to a scratch place first), relative to the scene file
  wait?: Anchor; // ready when this shows
  settle?: number; // seconds to wait after each step settles
};

export type Scene = {
  version: 1;
  app: App;
  name: string;
  size: [number, number];
  themes: Theme[];
  out: string; // where images go, relative to the scene file
  raw?: string; // a scene with no [open]: its raw images, "shot-{theme}.webp", relative to the file
  about?: string;
  open?: Open;
  steps: Step[];
  marks: Mark[];
  path?: string; // the file it was read from
};

export class SceneError extends Error {
  problems: string[];
  constructor(problems: string[], file = "") {
    super((file ? `${file}:\n  ` : "") + problems.join("\n  "));
    this.problems = problems;
    this.name = "SceneError";
  }
}

const isPt = (v: unknown): v is Point => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "number");
const isRect = (v: unknown): v is Rect =>
  Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number") && v[2] > 0 && v[3] > 0;
const anchors = (v: unknown): unknown[] => (Array.isArray(v) ? v : [v]);

/** The problems with one mark (empty when it is fine). */
export function markProblems(m: Record<string, any>, i: number): string[] {
  const k = m.kind;
  if (!KINDS.includes(k)) return [`mark ${i}: kind is one of ${KINDS.join(", ")}, not ${JSON.stringify(k)}`];
  const w = `mark ${i} (${k})`;
  const p: string[] = [];
  const onOr = (pix: string, ok: (v: unknown) => boolean, what: string, many = false) => {
    if ("on" in m) {
      if (!many && Array.isArray(m.on) && k !== "box") p.push(`${w}: on is one anchor`);
      anchors(m.on).forEach((a, j) =>
        p.push(...anchorProblems(a, Array.isArray(m.on) ? `${w} on[${j + 1}]` : `${w} on`)),
      );
      if (Array.isArray(m.on) && m.on.length === 0) p.push(`${w}: on lists no anchors`);
    } else if (!(pix in m)) p.push(`${w}: needs on = { … } (a part of the app) or ${pix} = ${what}`);
    else if (!ok(m[pix])) p.push(`${w}: ${pix} must be ${what}`);
  };
  const target = (key: string) => {
    if (!(key in m)) return p.push(`${w}: needs ${key}, a point [x, y] or a part of the app { label = "…" }`);
    if (isPt(m[key])) return;
    p.push(
      ...anchorProblems(
        Object.fromEntries(Object.entries(m[key]).filter(([x]) => !["place", "dx", "dy"].includes(x))),
        `${w} ${key}`,
      ),
    );
    if (m[key].place !== undefined && !PLACES.includes(m[key].place))
      p.push(`${w} ${key}: place is one of ${PLACES.join(", ")}`);
  };
  if (k === "number" || k === "letter") {
    if (!(typeof m.n === "string" || Number.isInteger(m.n))) p.push(`${w}: n must be a number or letter`);
    onOr("at", isPt, "[x, y]");
    if (m.size !== undefined) p.push(`${w}: a marker has one size, the kit's small key (size is gone)`);
  } else if (k === "box") onOr("rect", isRect, "[x, y, width, height]", true);
  else if (k === "crop" || k === "redact") onOr("rect", isRect, "[x, y, width, height]");
  else if (k === "focus") {
    if ("on" in m) {
      anchors(m.on).forEach((a, j) => p.push(...anchorProblems(a, `${w} on[${j + 1}]`)));
      if (Array.isArray(m.on) && !m.on.length) p.push(`${w}: on lists no anchors`);
    } else if (!(Array.isArray(m.regions) && m.regions.length && m.regions.every(isRect)))
      p.push(`${w}: needs on = [{ … }, …] (parts of the app) or regions = [[x, y, width, height], …]`);
  } else if (k === "arrow") {
    if ("points" in m) {
      if (!(Array.isArray(m.points) && m.points.length >= 2 && m.points.every(isPt)))
        p.push(`${w}: points must be two or more [x, y]`);
    } else {
      target("from");
      target("to");
    }
    if (m.via !== undefined && !(Array.isArray(m.via) && m.via.every(isPt))) p.push(`${w}: via must be [[x, y], …]`);
    if (m.elbow !== undefined && !["h", "v"].includes(m.elbow))
      p.push(`${w}: elbow is h (across first) or v (down first)`);
  } else if (k === "pen") {
    if (!(Array.isArray(m.points) && m.points.length >= 1 && m.points.every(isPt)))
      p.push(`${w}: points must be one or more [x, y]`);
    if (m.color !== undefined && !isPenColor(m.color)) p.push(`${w}: color is #rrggbb`);
    if (m.size !== undefined && !PEN_SIZES.includes(m.size)) p.push(`${w}: size is one of ${PEN_SIZES.join(", ")}`);
  } else if (k === "text") {
    if (!(typeof m.text === "string" && m.text.trim())) p.push(`${w}: text must be some words`);
    onOr("at", isPt, "[x, y]");
    if (m.side !== undefined && !SIDES.includes(m.side)) p.push(`${w}: side is one of ${SIDES.join(", ")}`);
    if (m.width !== undefined && !(typeof m.width === "number" && m.width > 0)) p.push(`${w}: width is in pixels`);
  }
  if (m.place !== undefined && !PLACES.includes(m.place)) p.push(`${w}: place is one of ${PLACES.join(", ")}`);
  if (m.style !== undefined && !["active", "tint"].includes(m.style)) p.push(`${w}: style is active or tint`);
  if (k === "redact" && m.mode !== undefined && !["well", "glass"].includes(m.mode))
    p.push(`${w}: mode is well or glass`);
  return p;
}

function stepProblems(s: Record<string, any>, i: number): string[] {
  const keys = Object.keys(s);
  const w = `step ${i}`;
  if (keys.length !== 1 || !STEP_KEYS.includes(keys[0] as never))
    return [`${w}: a step does one of ${STEP_KEYS.join(", ")} (it has ${keys.join(", ") || "nothing"})`];
  const k = keys[0],
    v = s[k];
  if (["click", "dblclick", "hover", "scroll", "wait"].includes(k)) return anchorProblems(v, `${w} (${k})`);
  if (k === "sleep") return typeof v === "number" && v >= 0 ? [] : [`${w}: sleep is seconds`];
  return typeof v === "string" && v ? [] : [`${w}: ${k} must be some text`];
}

/** Checks a parsed scene (from TOML, JSON or code). Throws SceneError with every problem found. */
export function parseScene(d: Record<string, any>, file = ""): Scene {
  const p: string[] = [];
  if ((d.version ?? 1) !== 1) p.push(`version ${d.version} is not known (this tool reads version 1)`);
  const app = d.app ?? "paperboat";
  if (!APPS.includes(app)) p.push(`app is one of ${APPS.join(", ")}, not ${JSON.stringify(app)}`);
  const size = d.size ?? [1440, 900];
  if (!isPt(size)) p.push("size must be [width, height]");
  const themes = d.themes ?? [...THEMES];
  if (!(Array.isArray(themes) && themes.length && themes.every((t) => THEMES.includes(t))))
    p.push("themes lists light, dark or both");
  const name = d.name ?? (file ? baseName(file).replace(/\.scene\.toml$|\.toml$|\.json$/, "") : "");
  if (!/^[\w.-]+$/.test(name)) p.push("name is the images' file name: letters, digits, - _ .");
  const open = d.open;
  if (open !== undefined) {
    if (!!open.url === !!open.launch)
      p.push("open: give url (an app already running) or launch (the app to start), one of them");
    if (open.wait !== undefined) p.push(...anchorProblems(open.wait, "open (wait)"));
    if (open.folder !== undefined && typeof open.folder !== "string") p.push("open: folder is a path");
  }
  const steps: Record<string, any>[] = d.step ?? d.steps ?? [];
  steps.forEach((s, i) => p.push(...stepProblems(s, i + 1)));
  const marks: Record<string, any>[] = d.mark ?? d.marks ?? [];
  marks.forEach((m, i) => p.push(...markProblems(m, i + 1)));
  const usesAnchors =
    marks.some((m) => "on" in m || (m.from && !isPt(m.from)) || (m.to && !isPt(m.to))) || steps.length > 0;
  if (usesAnchors && !open)
    p.push("the marks or steps name parts of the app, so the scene needs [open] (url or launch)");
  if (d.raw !== undefined && (typeof d.raw !== "string" || !d.raw.includes("{theme}")))
    p.push('raw is a file name with {theme} in it, such as "scripts-{theme}.webp"');
  if (!open && d.raw === undefined)
    p.push("the scene needs [open] (to capture the app) or raw (images it already has)");
  if (p.length) throw new SceneError(p, file);
  return {
    version: 1,
    app,
    name,
    size: [size[0], size[1]],
    themes,
    out: d.out ?? ".",
    raw: d.raw,
    about: d.about,
    open,
    steps: steps as Step[],
    marks: marks as Mark[],
    path: file || undefined,
  };
}

const baseName = (file: string) => file.split(/[\\/]/).pop() ?? file;

/** A scene from its file's text: TOML, or JSON when `file` ends in .json. `file` names it in the problems. */
export function sceneFromText(text: string, file = ""): Scene {
  let d: Record<string, any>;
  try {
    d = file.endsWith(".json") ? JSON.parse(text) : parseToml(text);
  } catch (e) {
    throw new SceneError(
      [`not valid ${file.endsWith(".json") ? "JSON" : "TOML"}: ${(e as Error).message.split("\n")[0]}`],
      file,
    );
  }
  return parseScene(d, file);
}

// ---- writing: keys in a fixed order, anchors as inline tables, so a diff shows only what changed ----

const MARK_ORDER = [
  "kind",
  "n",
  "on",
  "place",
  "dx",
  "dy",
  "at",
  "rect",
  "regions",
  "from",
  "to",
  "via",
  "points",
  "elbow",
  "head",
  "smooth",
  "side",
  "text",
  "meta",
  "width",
  "area",
  "ring",
  "mode",
  "style",
  "color",
  "size",
  "legend",
  "ref",
];
const ANCHOR_ORDER = ["help", "attr", "css", "label", "text", "lines", "in", "nth", "pad", "place", "dx", "dy"];

const tomlKey = (k: string) => (/^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k));
export function tomlValue(v: unknown): string {
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  if (typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `[${v.map(tomlValue).join(", ")}]`;
  if (v && typeof v === "object") {
    const keys = Object.keys(v);
    const order = isAnchor(v) ? ANCHOR_ORDER : [];
    keys.sort(
      (a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || (order.length ? 0 : a.localeCompare(b)),
    );
    return `{ ${keys.map((k) => `${tomlKey(k)} = ${tomlValue((v as any)[k])}`).join(", ")} }`;
  }
  throw new TypeError(`cannot write ${String(v)} as TOML`);
}

export function sceneToml(s: Scene): string {
  const L: string[] = ["version = 1", `app = ${tomlValue(s.app)}`, `name = ${tomlValue(s.name)}`];
  if (s.about) L.push(`about = ${tomlValue(s.about)}`);
  if (s.size[0] !== 1440 || s.size[1] !== 900) L.push(`size = ${tomlValue(s.size)}`);
  if (s.themes.length !== 2) L.push(`themes = ${tomlValue(s.themes)}`);
  if (s.out !== ".") L.push(`out = ${tomlValue(s.out)}`);
  if (s.raw) L.push(`raw = ${tomlValue(s.raw)}`);
  if (s.open) {
    L.push("", "[open]");
    for (const k of ["url", "launch", "folder", "wait", "settle"] as const)
      if (s.open[k] !== undefined) L.push(`${k} = ${tomlValue(s.open[k])}`);
  }
  for (const st of s.steps) {
    const [k, v] = Object.entries(st)[0];
    L.push("", "[[step]]", `${k} = ${tomlValue(v)}`);
  }
  for (const m of s.marks) {
    L.push("", "[[mark]]");
    const keys = Object.keys(m).sort(
      (a, b) => (MARK_ORDER.indexOf(a) + 1 || 99) - (MARK_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b),
    );
    for (const k of keys) if ((m as any)[k] !== undefined) L.push(`${k} = ${tomlValue((m as any)[k])}`);
  }
  return L.join("\n") + "\n";
}

/** The legend: the numbered and lettered marks that have a legend line, as reST (default) or Markdown. */
export function legend(s: Scene, format: "rst" | "md" = "rst"): string {
  const rows = s.marks.filter(
    (m) => (m.kind === "number" || m.kind === "letter" || (m.kind === "text" && m.n !== undefined)) && m.legend,
  );
  return rows
    .map((m) => {
      const ref = m.ref ? `${s.name}-${m.ref}` : "";
      return format === "rst"
        ? `${ref ? `.. _${ref}:\n\n` : ""}* **${m.n}** ${m.legend}\n`
        : `- **${m.n}** ${m.legend}${ref ? ` {#${ref}}` : ""}\n`;
    })
    .join(format === "rst" ? "\n" : "");
}
