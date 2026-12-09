// The scene runner, in the page: what a scene needs from the window it shows. It finds the scene's parts (anchors.ts),
// places the marks on them in pixels (resolve.ts) and lists what else could be anchored; it can also do the scene's
// steps with the page's own events. The in-app Screenshot uses it on the live window, and Shots, which drives the app
// headless, calls the same runner in the page (`window.paperboatScenes`, set by `installSceneRunner`) instead of
// keeping its own copy: one way to read a scene and find its parts, whoever takes the picture.
import {
  anchorKey,
  describe,
  resolveInPage,
  suggestInPage,
  type Anchor,
  type Point,
  type Rect,
  type Suggestion,
} from "./anchor.ts";
import { arrowGap, placeMarks, sceneAnchors, type Drawn, type Placed } from "./resolve.ts";
import { legend, parseScene, sceneFromText, sceneToml, type Scene, type Step } from "./scene.ts";

/** The runner's version: a driver checks it before it calls the runner of a page it didn't build. */
export const SCENE_RUNNER_VERSION = 1;

/** What a scene looks like on the page now: Shots' `<name>-<theme>.marks.json` (with `app`, `theme` and `url` added). */
export type Measured = {
  /** The page's size, in CSS pixels. */
  size: [number, number];
  /** The marks that found their parts, in pixels, in the scene's order (the crop among them). */
  marks: Drawn[];
  /** Each of the scene's marks: placed, or waiting for the parts that are not on the page now. */
  placed: Placed[];
  /** Each anchor the scene names, described (`label "Files"`) → its box, rounded to 0.1 px. */
  anchors: Record<string, Rect>;
  /** The same, keyed by anchorKey: what the editor looks a mark's part up by. */
  boxes: Record<string, Rect>;
  /** Why each anchor that did not resolve didn't ("label \"Files\": nothing visible matches"). */
  errors: string[];
  /** What else could be anchored on the page now, for the editor and for agents. */
  suggestions: Suggestion[];
};

const r1 = (r: Rect) => r.map((v) => Math.round(v * 10) / 10) as Rect;

/** The boxes of `anchors` on the page now, by anchorKey, and why the others did not resolve. */
export function findParts(anchors: Anchor[]): { boxes: Map<string, Rect>; errors: string[] } {
  const found = resolveInPage(anchors);
  const boxes = new Map<string, Rect>(),
    errors: string[] = [];
  found.forEach((f, i) => {
    if ("rect" in f) boxes.set(anchorKey(anchors[i]), f.rect);
    else errors.push(f.error);
  });
  return { boxes, errors };
}

/** The scene on the page as it is now: its parts, its marks in pixels, and what else could be anchored. */
export function measureScene(s: Scene, { suggest = true }: { suggest?: boolean } = {}): Measured {
  const want = sceneAnchors(s);
  const { boxes, errors } = findParts(want);
  const placed = placeMarks(s, boxes, arrowGap());
  const anchors: Record<string, Rect> = {},
    keyed: Record<string, Rect> = {};
  for (const a of want) {
    const r = boxes.get(anchorKey(a));
    if (!r) continue;
    anchors[describe(a)] = r1(r);
    keyed[anchorKey(a)] = r;
  }
  return {
    size: [innerWidth, innerHeight],
    marks: placed.flatMap((p) => (p.drawn ? [p.drawn] : [])),
    placed,
    anchors,
    boxes: keyed,
    errors,
    suggestions: suggest ? suggestInPage() : [],
  };
}

const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

/** Waits until the anchor names exactly one visible thing (`timeout` seconds); returns its box. */
export async function waitForPart(a: Anchor, timeout = 20): Promise<Rect> {
  const until = Date.now() + timeout * 1000;
  for (;;) {
    const [f] = resolveInPage([a]);
    if ("rect" in f) return f.rect;
    if (Date.now() > until) throw new Error(`waited ${timeout} s for ${describe(a)}: ${f.error}`);
    await sleep(0.1);
  }
}

/** The middle of a part, where a step clicks: what a driver with real input (Shots) moves its pointer to. */
export async function stepPoint(a: Anchor, timeout = 20): Promise<Point> {
  const r = await waitForPart(a, timeout);
  return [r[0] + r[2] / 2, r[1] + r[3] / 2];
}

const MOUSE = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const;
function mouseAt([x, y]: Point, kind: "click" | "dblclick" | "hover") {
  const el = document.elementFromPoint(x, y) ?? document.body;
  const at = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window };
  if (kind === "hover") {
    for (const t of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"])
      el.dispatchEvent(new MouseEvent(t, at));
    return;
  }
  (el as HTMLElement).focus?.();
  for (const t of MOUSE) el.dispatchEvent(new MouseEvent(t, { ...at, detail: 1 }));
  if (kind === "dblclick") {
    for (const t of MOUSE) el.dispatchEvent(new MouseEvent(t, { ...at, detail: 2 }));
    el.dispatchEvent(new MouseEvent("dblclick", { ...at, detail: 2 }));
  }
}

/** A key as the browser names it ("Control+Enter"), pressed on the focus with the page's own events. */
function pressKey(chord: string) {
  const parts = chord.split("+"),
    key = parts.pop() ?? "";
  const mods = new Set(parts.map((p) => p.toLowerCase()));
  const named = key.length === 1 ? key.toLowerCase() : key;
  const code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key;
  const init = {
    key: named,
    code,
    bubbles: true,
    cancelable: true,
    ctrlKey: mods.has("control") || mods.has("ctrl"),
    altKey: mods.has("alt"),
    shiftKey: mods.has("shift"),
    metaKey: mods.has("meta"),
  };
  const to = document.activeElement ?? document.body;
  to.dispatchEvent(new KeyboardEvent("keydown", init));
  to.dispatchEvent(new KeyboardEvent("keyup", init));
}

function typeText(text: string) {
  const el = document.activeElement as HTMLInputElement | null;
  if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) {
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
    set?.call(el, el.value + text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  } else document.execCommand("insertText", false, text);
}

/**
 * One of a scene's steps, with the page's own events (`i` names it in an error). A driver with real input, such as
 * Shots in headless Chromium, does clicks, keys and typing itself and uses `stepPoint`; this is for a page alone.
 */
export async function runStep(st: Step, i: number, settle = 0.3): Promise<void> {
  const [k, v] = Object.entries(st)[0] as [keyof Step, unknown];
  try {
    switch (k) {
      case "click":
      case "dblclick":
      case "hover":
        mouseAt(await stepPoint(v as Anchor), k);
        break;
      case "scroll": {
        const [f] = resolveInPage({ anchors: [v as Anchor], scroll: true });
        if ("error" in f) throw new Error(f.error);
        break;
      }
      case "press":
        for (const key of String(v).split(/\s+/)) pressKey(key);
        break;
      case "type":
        typeText(String(v));
        break;
      case "wait":
        await waitForPart(v as Anchor);
        break;
      case "sleep":
        await sleep(Number(v));
        return;
      case "eval":
        // a scene's own JavaScript, as Shots runs it (page.evaluate): scenes are files the user wrote or saved
        // biome-ignore lint/security/noGlobalEval: the step is code by definition
        await (0, eval)(String(v));
        break;
    }
  } catch (e) {
    throw new Error(`step ${i} (${k}): ${(e as Error).message}`);
  }
  await sleep(settle);
}

/** The whole scene on this page: wait for `[open] wait`, do the steps, then measure. */
export async function runScene(s: Scene): Promise<Measured> {
  const settle = s.open?.settle ?? 0.3;
  if (s.open?.wait) await waitForPart(s.open.wait, 30);
  for (const [i, st] of s.steps.entries()) await runStep(st, i + 1, settle);
  return measureScene(s);
}

/** What `window.paperboatScenes` holds: the runner and the scene format, for a driver in the page. */
export type SceneRunner = {
  version: number;
  /** A scene from its parsed TOML or JSON, checked (throws SceneError with every problem). */
  parse: (d: Record<string, unknown>) => Scene;
  /** A scene from its file's text. */
  fromText: (text: string, file?: string) => Scene;
  toml: (s: Scene) => string;
  legend: (s: Scene, format?: "rst" | "md") => string;
  measure: (s: Scene, o?: { suggest?: boolean }) => Measured;
  run: (s: Scene) => Promise<Measured>;
  step: (st: Step, i: number, settle?: number) => Promise<void>;
  point: (a: Anchor, timeout?: number) => Promise<Point>;
  find: (anchors: Anchor[]) => ReturnType<typeof resolveInPage>;
  suggest: () => Suggestion[];
};

/** The runner as `window.paperboatScenes` (the kit's Screenshot sets it; Shots calls it), and returns it. */
export function installSceneRunner(w: { paperboatScenes?: SceneRunner } = globalThis as never): SceneRunner {
  const r: SceneRunner = {
    version: SCENE_RUNNER_VERSION,
    parse: (d) => parseScene(d as Record<string, never>),
    fromText: sceneFromText,
    toml: sceneToml,
    legend,
    measure: measureScene,
    run: runScene,
    step: runStep,
    point: stepPoint,
    find: (anchors) => resolveInPage(anchors),
    suggest: suggestInPage,
  };
  w.paperboatScenes = r;
  return r;
}
