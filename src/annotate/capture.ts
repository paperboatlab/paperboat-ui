// The capture, in the browser: the window as the user sees it, through the browser's own screen capture of this tab
// (getDisplayMedia, preferring the current tab; the browser asks every time and no page can skip that). One stream
// gives every theme: the window flips its theme for a frame, then back. For the docs' size the window is resized
// for the capture, then back. Each frame keeps the boxes of the parts its marks name and the parts it offers, so
// the marks stay on parts (Retake). Then the marked image as PNG or WebP: the kit's marks (marksSvg) over the frame,
// painted with the page's own tokens and fonts, cut to the crop. A frame has its screen's own pixels, two across for
// each one of the page on a screen of double density, and so has the marked image; boxes, marks and the crop are in
// the page's. Browser only; Screenshot.tsx drives it.
import { anchorKey, suggestInPage, type Anchor, type Rect, type Suggestion } from "./anchor.ts";
import { marksSvg, type Mark as KitMark } from "./marksModel.ts";
import { cropRect, type Drawn } from "./resolve.ts";
import { findParts } from "./runner.ts";
import type { Theme } from "./scene.ts";
import { needsHttps } from "../plainHttp.ts";
import { inPaperboatWindow } from "../workspace/workspaceModel.ts";

/** One theme's capture: the frame (a PNG data URL, in the screen's pixels), its parts' boxes by anchorKey and what it
 *  offers, both in CSS pixels. */
export type ShotFrame = { theme: Theme; image: string; boxes: Record<string, Rect>; parts: Suggestion[] };
/** A capture: its size in CSS pixels and a frame per theme, the theme first taken first. */
export type Captured = { size: [number, number]; frames: ShotFrame[] };

/** Every box a frame knows, by anchorKey: the parts it offers (where a new mark goes) and the ones its marks named. */
export function frameBoxes(f: Pick<ShotFrame, "boxes" | "parts">): Map<string, Rect> {
  const m = new Map<string, Rect>(f.parts.map((p) => [anchorKey(p.anchor), p.rect]));
  for (const [k, r] of Object.entries(f.boxes)) m.set(k, r);
  return m;
}

/** The browser's prompt was refused or closed: nothing was captured. */
export class CaptureRefused extends Error {
  constructor(message = "The browser didn't share the window") {
    super(message);
    this.name = "CaptureRefused";
  }
}

/** What the browser shared when it wasn't this tab (paperboat-ui#274): the marks name this window's parts, so any
 *  other surface is stopped at once. `surface` is the catalogue's words for it (kit.msg.capture-not-this-tab). */
export class CaptureNotThisTab extends Error {
  readonly surface: string;
  constructor(surface: string) {
    super(`The browser shared ${surface}, not this tab`);
    this.name = "CaptureNotThisTab";
    this.surface = surface;
  }
}

type CaptureHandle = { handle?: string } | null;
type SharedTrack = MediaStreamTrack & { getCaptureHandle?: () => CaptureHandle };

/** Names this tab for the capture (Capture Handle, where the browser has it): a random handle, which a capture of
 *  this tab carries and one of another tab doesn't. Null where the browser can't, or not from a frame. */
function nameThisTab(): string | null {
  const media = navigator.mediaDevices as MediaDevices & {
    setCaptureHandleConfig?: (c: { handle: string; exposeOrigin?: boolean; permittedOrigins: string[] }) => void;
  };
  if (typeof media.setCaptureHandleConfig !== "function") return null;
  const handle = `paperboat-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  try {
    media.setCaptureHandleConfig({ handle, permittedOrigins: [window.location.origin] });
    return handle;
  } catch {
    return null; // an iframe, or a browser that refuses it: the surface alone says
  }
}

/** What `track` shares, when it isn't this tab: the screen or a window (its displaySurface), or another tab (a
 *  handle that isn't `ours`, where the browser gives one); null when it is this tab, or the browser doesn't say. */
export function notThisTab(track: SharedTrack | undefined, ours: string | null): string | null {
  if (!track) return "nothing";
  const surface = (track.getSettings?.() as { displaySurface?: string } | undefined)?.displaySurface;
  if (surface === "monitor") return "the whole screen";
  if (surface === "window") return "a window";
  if (surface !== undefined && surface !== "browser") return "another surface";
  if (ours && typeof track.getCaptureHandle === "function" && track.getCaptureHandle()?.handle !== ours)
    return "another tab";
  return null;
}

/** Where a frame comes from: the tab's stream, or an app's own (Electron's capturePage) or a test's. */
export type FrameSource = {
  /** The window now, `size` CSS pixels big, as a PNG data URL in the screen's own pixels: the marked image has as many. */
  frame: (size: [number, number]) => Promise<string>;
  /** Ends the capture; done once the page is its own size again. */
  stop: () => void | Promise<void>;
};

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The browser's capture of this tab: asks the user (every time), then gives frames until stopped. */
export async function tabSource({ pointer = false }: { pointer?: boolean } = {}): Promise<FrameSource> {
  if (!navigator.mediaDevices) throw new Error(needsHttps("A screenshot"));
  let stream: MediaStream;
  // a Paperboat window's own shell grants a page only its own window, with no prompt (the Launcher, paperboat#485);
  // in a browser tab the prompt offers other tabs, windows and the screen too (paperboat-ui#274)
  const tab = !inPaperboatWindow();
  const ours = tab ? nameThisTab() : null;
  const own = () => `${innerWidth}x${innerHeight}`;
  const before = own();
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      // the page at its own device pixels (a tab's capture is scaled down to a small default otherwise)
      video: {
        displaySurface: "browser",
        cursor: pointer ? "always" : "never",
        width: { ideal: Math.round(screen.width * devicePixelRatio) },
        height: { ideal: Math.round(screen.height * devicePixelRatio) },
        frameRate: { ideal: 30 },
      } as MediaTrackConstraints,
      audio: false,
      // this tab first in the prompt (Chrome), this tab among those offered, no screen to pick where the browser can
      // leave it out, and no switching to another tab once shared
      preferCurrentTab: true,
      selfBrowserSurface: "include",
      monitorTypeSurfaces: "exclude",
      surfaceSwitching: "exclude",
    } as DisplayMediaStreamOptions);
  } catch (e) {
    const name = (e as Error).name;
    if (name === "NotAllowedError" || name === "AbortError") throw new CaptureRefused();
    throw e;
  }
  const other = tab ? notThisTab(stream.getVideoTracks()[0], ours) : null;
  if (other) {
    for (const t of stream.getTracks()) t.stop();
    throw new CaptureNotThisTab(other);
  }
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  const one = () =>
    new Promise<void>((r) => {
      const v = video as HTMLVideoElement & { requestVideoFrameCallback?: (f: () => void) => number };
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => r());
      else requestAnimationFrame(() => r());
      setTimeout(r, 300); // a still window sends no new frame: the last one is the window as it is
    });
  // two new frames: the first can be one the browser took before the window changed (a theme, a toast hidden)
  const fresh = async () => {
    await one();
    await one();
  };
  // Sharing a tab makes the browser show its own bar ("Sharing this tab"), which resizes the page as it comes: wait
  // until the page's size holds still and the frames are of that size, so the parts' boxes and the frame agree.
  const agree = () =>
    video.videoHeight > 0 &&
    Math.abs(video.videoWidth / video.videoHeight - innerWidth / (innerHeight || 1)) < 4 / video.videoHeight;
  for (let i = 0, still = 0, last = ""; i < 30 && still < 3; i++) {
    await new Promise((r) => setTimeout(r, 100));
    const now = `${innerWidth}x${innerHeight}`;
    still = now === last && agree() ? still + 1 : 0;
    last = now;
  }
  return {
    frame: async ([w, h]) => {
      await fresh();
      for (let i = 0; i < 20 && !agree(); i++) await new Promise((r) => setTimeout(r, 50));
      // the screen's density, as far as the video has it (its sides are even numbers: a pixel or two short of the page)
      const density = Math.max(1, Math.min(devicePixelRatio, (video.videoWidth + 2) / w));
      const c = document.createElement("canvas");
      c.width = Math.round(w * density);
      c.height = Math.round(h * density);
      c.getContext("2d")?.drawImage(video, 0, 0, c.width, c.height);
      return c.toDataURL("image/png");
    },
    stop: async () => {
      for (const t of stream.getTracks()) t.stop();
      video.srcObject = null;
      // the browser's bar goes a moment later: what opens next would grow and move under the pointer
      for (let i = 0; i < 20 && own() !== before; i++) await wait(50);
    },
  };
}

/** The theme the window shows: `<html data-theme>`, else the system's. */
export function showingTheme(): Theme {
  const t = document.documentElement.dataset.theme;
  if (t === "light" || t === "dark") return t;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** The class on `<html>` while a capture runs: toasts hidden (when asked), no transition or caret blinking. */
export const SHOOTING = "pb-shooting";

/** Resizes the window to `size` (CSS pixels of its page) and gives back the way to its own size; throws if it can't. */
export type Resize = (size: [number, number]) => Promise<() => Promise<void>>;

/** The window resized from the page (window.resizeTo, which a window the page opened, or an app window, allows). */
export const resizeWindow: Resize = async ([w, h]) => {
  const before: [number, number] = [outerWidth, outerHeight];
  const settled = async () => {
    for (let i = 0; i < 20; i++) {
      await wait(50);
      if (innerWidth === w && innerHeight === h) return true;
    }
    return false;
  };
  if (innerWidth !== w || innerHeight !== h) {
    window.resizeTo(w + (outerWidth - innerWidth), h + (outerHeight - innerHeight));
    if (!(await settled()))
      throw new Error(
        `This window can't be resized to ${w} × ${h} (it is ${innerWidth} × ${innerHeight}); take the window's own size, or use Shots for the docs`,
      );
  }
  return async () => {
    window.resizeTo(...before);
    await wait(100);
  };
};

/**
 * Captures the window in each theme from `source`: hides what it is asked to (`leaveOut`: toasts), resizes the window
 * when `size` is given (`resize`), flips the theme for the other one, and keeps, for each frame, the boxes of
 * `anchors` and the parts on offer. The window comes back as it was, whatever happens.
 */
export async function captureFrames({
  source,
  themes,
  anchors = [],
  size,
  resize = resizeWindow,
  leaveOut = true,
}: {
  source: FrameSource;
  themes: Theme[];
  anchors?: Anchor[];
  size?: [number, number];
  resize?: Resize;
  leaveOut?: boolean;
}): Promise<Captured> {
  const root = document.documentElement;
  const before = root.dataset.theme;
  root.classList.add(SHOOTING);
  root.classList.toggle(`${SHOOTING}-quiet`, leaveOut);
  let restore: (() => Promise<void>) | null = null;
  try {
    if (size) restore = await resize(size);
    const at: [number, number] = [innerWidth, innerHeight];
    const frames: ShotFrame[] = [];
    for (const theme of themes) {
      if (showingTheme() !== theme) root.dataset.theme = theme;
      await nextFrame();
      await wait(60); // canvases (plots, the editor) redraw on the theme's change
      await nextFrame();
      const { boxes } = findParts(anchors);
      const parts = suggestInPage();
      frames.push({ theme, image: await source.frame(at), boxes: Object.fromEntries(boxes), parts });
    }
    return { size: at, frames };
  } finally {
    if (before === undefined) delete root.dataset.theme;
    else root.dataset.theme = before;
    root.classList.remove(SHOOTING, `${SHOOTING}-quiet`);
    if (restore) await restore();
  }
}

// ---- the marked image ----

let cssMemo: Promise<string> | null = null;

const toDataUrl = (blob: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(r.error);
    r.readAsDataURL(blob);
  });

/**
 * The page's CSS a marked image needs, as one text: the tokens and the marks' paint (every rule of the page's
 * stylesheets that sets :root, a theme or .pb-marks and .mark), and the fonts the marks use, inlined, since an image
 * loads nothing. Read once.
 */
export function marksCss(): Promise<string> {
  cssMemo ??= (async () => {
    const out: string[] = [];
    const fonts: CSSFontFaceRule[] = [];
    const walk = (rules: CSSRuleList) => {
      for (const r of Array.from(rules)) {
        if (r instanceof CSSImportRule) {
          if (r.styleSheet) walk(r.styleSheet.cssRules);
        } else if (r instanceof CSSFontFaceRule) fonts.push(r);
        else if (r instanceof CSSStyleRule) {
          if (/:root|\.pb-marks|\.mark|\.theme-|\[data-theme|\[data-app/.test(r.selectorText)) out.push(r.cssText);
        } else if (r instanceof CSSMediaRule || r instanceof CSSSupportsRule) {
          if (/:root|\.pb-marks|\.mark|\.theme-/.test(r.cssText)) out.push(r.cssText);
        }
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        walk(sheet.cssRules);
      } catch {
        /* another origin's stylesheet: nothing of the kit's */
      }
    }
    const style = getComputedStyle(document.documentElement);
    const families = new Set(
      [style.getPropertyValue("--font-sans"), style.getPropertyValue("--font-mono")]
        .flatMap((f) => f.split(","))
        .map((f) => f.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean),
    );
    for (const f of fonts) {
      const family = f.style
        .getPropertyValue("font-family")
        .trim()
        .replace(/^["']|["']$/g, "");
      if (!families.has(family)) continue;
      const base = f.parentStyleSheet?.href ?? location.href;
      let text = f.cssText;
      for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
        if (m[1].startsWith("data:")) continue;
        try {
          const blob = await (await fetch(new URL(m[1], base))).blob();
          text = text.replace(m[0], `url("${await toDataUrl(blob)}")`);
        } catch {
          /* a font that won't load: the image falls back to the next face */
        }
      }
      out.unshift(text);
    }
    return out.join("\n");
  })();
  return cssMemo;
}

/**
 * The marked image as one standalone SVG: the frame with the kit's marks over it, in `app`'s accent and `theme`,
 * painted by `css` (marksCss), cut to the crop (the last crop mark, else the whole frame). The pen's strokes have their
 * thin edge (the window's own background) unless `edge` is false: a picture has no window. `density` is the frame's
 * pixels for one of the page, across and down: the SVG is that many times as big, and cut between two of them, so a
 * frame's pixel is one of the image's. `crop` is in CSS pixels, `pixels` the SVG's own size.
 */
export function markedSvg(
  size: [number, number],
  drawn: readonly Drawn[],
  image: string | undefined,
  {
    app,
    theme,
    css,
    scale,
    edge,
    density: [across, down] = [1, 1],
  }: { app: string; theme: Theme; css: string; scale?: number; edge?: boolean; density?: [number, number] },
): { svg: string; crop: Rect; pixels: [number, number] } {
  const [x, y, w, h] = cropRect(drawn, size);
  const [left, top] = [Math.round(x * across), Math.round(y * down)];
  const pixels: [number, number] = [Math.round((x + w) * across) - left, Math.round((y + h) * down) - top];
  const crop: Rect = [left / across, top / down, pixels[0] / across, pixels[1] / down];
  const marks = drawn.filter((m): m is KitMark => m.kind !== "crop");
  const inner = marksSvg(size, marks, { app, theme, image, id: `shot-${theme}`, scale, edge });
  const esc = (s: string) => s.replace(/]]>/g, "]]]]><![CDATA[>");
  return {
    crop,
    pixels,
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" data-app="${app}" data-theme="${theme}" width="${pixels[0]}" height="${pixels[1]}" ` +
      `viewBox="${crop.join(" ")}" preserveAspectRatio="none"><style><![CDATA[${esc(css)}]]></style>${inner}</svg>`,
  };
}

/** The pixels `image` has for one of `size`'s, across and down: its screen's density. 1 with no image, or a smaller one. */
async function densityOf(image: string | undefined, [w, h]: [number, number]): Promise<[number, number]> {
  if (!image) return [1, 1];
  const img = new Image();
  img.src = image;
  await img.decode();
  return [Math.max(1, img.naturalWidth / w), Math.max(1, img.naturalHeight / h)];
}

/**
 * The marked image as PNG, WebP or JPEG, a pixel for each of the frame's: the standalone SVG drawn onto a canvas.
 * `image` is the frame (a URL or data URI), as dense as its screen; a picture is not embedded in it but painted by
 * `under` onto the canvas first (`crop`: the region it is cut to), at its own resolution; `scale` is the marks' size
 * (editor.ts markScaleFor).
 */
export async function rasterize(
  size: [number, number],
  drawn: readonly Drawn[],
  image: string | undefined,
  o: {
    app: string;
    theme: Theme;
    type?: "image/png" | "image/webp" | "image/jpeg";
    quality?: number;
    css?: string;
    scale?: number;
    /** The pen's thin edge (default: yes, for a screenshot); a picture has none (`false`). */
    edge?: boolean;
    under?: (g: CanvasRenderingContext2D, crop: Rect) => void;
  },
): Promise<Blob> {
  const { svg, crop, pixels } = markedSvg(size, drawn, image, {
    app: o.app,
    theme: o.theme,
    css: o.css ?? (await marksCss()),
    scale: o.scale,
    edge: o.edge,
    density: await densityOf(image, size),
  });
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = pixels[0];
  c.height = pixels[1];
  const g = c.getContext("2d")!;
  o.under?.(g, crop);
  g.drawImage(img, 0, 0);
  return new Promise<Blob>((ok, no) =>
    c.toBlob(
      (b) => (b ? ok(b) : no(new Error("The image could not be made"))),
      o.type ?? "image/png",
      o.quality ?? 0.9,
    ),
  );
}

/** A PNG on the clipboard. */
export async function copyImage(png: Blob): Promise<void> {
  if (!navigator.clipboard) throw new Error(needsHttps("Copying a picture"));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}
