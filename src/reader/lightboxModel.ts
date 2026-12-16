// The lightbox's pure half (malachite#442): when a picture opens, the words under it, and the size it takes in the
// window. The component, `Lightbox.tsx`, draws it and reads the facts from the page.

/** What opens in the lightbox: a picture, or a video with where it was (it plays on from there). */
export type LightboxItem =
  | { kind: "image"; src: string; caption: string }
  | { kind: "video"; src: string; caption: string; poster?: string; time: number; playing: boolean };

/** What the page says of an `<img>`, for `zoomable`. */
export interface ImageFacts {
  /** Inside a link, a button or a summary: its own click is that one's. */
  inControl: boolean;
  /** Marked `data-no-zoom`: a picture that must not open. */
  optOut: boolean;
  /** An icon (the kit's `.pb-icon` or an inline glyph), never a picture. */
  icon: boolean;
  /** The picture's own width and the width it is shown at. */
  naturalWidth: number;
  width: number;
}

/** The smallest picture that opens: under it (an emoji, a badge) there is nothing more to see. */
export const MIN_ZOOMABLE = 64;

/** Whether a click on this picture opens it. */
export const zoomable = (f: ImageFacts): boolean =>
  !f.inControl && !f.optOut && !f.icon && Math.max(f.naturalWidth, f.width) >= MIN_ZOOMABLE;

/** The words under a picture: its caption, else its title, else its alt text; "" when it has none. */
export const captionOf = (...words: (string | null | undefined)[]): string =>
  words.map((w) => (w ?? "").replace(/\s+/g, " ").trim()).find(Boolean) ?? "";

/** The size a picture of `natural` takes in a window of `view`: as large as fits with `margin` around it, but never
 *  more than `max` times its own size (a small screenshot fills the window softly, not as a blur of squares). */
export function fitSize(
  natural: { width: number; height: number },
  view: { width: number; height: number },
  margin = 24,
  max = 3,
): { width: number; height: number } {
  if (!(natural.width > 0 && natural.height > 0)) return { width: 0, height: 0 };
  const room = { width: Math.max(1, view.width - 2 * margin), height: Math.max(1, view.height - 2 * margin) };
  const k = Math.min(room.width / natural.width, room.height / natural.height, max);
  return { width: Math.round(natural.width * k), height: Math.round(natural.height * k) };
}
