// What the note graph's two layouts draw alike: the colours, read from the page's tokens at each frame, and a file's
// dot: its type's icon on a disc tinted in the type's colour (as the file tree's glyphs), and the open note's ring.
import { ICONS, type IconName } from "../icons/iconSet.ts";

/** A note or file: its label, and its type as the file tree shows it (`fileIconFor`: the icon and its tone,
 *  the --file-* colours, brand.html §11), so a note, a table, a Julia script or a Simplicial station reads
 *  as what it is. */
export type GraphNode = { id: string; label: string; icon?: IconName; tone?: string; missing?: boolean };

// an icon as a picture in one colour, drawn once and reused (the kit's icon rules, ui.css .pb-icon, inlined)
const pictures = new Map<string, HTMLImageElement>();
function picture(name: IconName, colour: string, redraw: () => void) {
  const key = `${name} ${colour}`;
  let img = pictures.get(key);
  if (!img) {
    const [box, body, line] = ICONS[name] as readonly [string, string, true?];
    const stroke = `fill:none;stroke:${colour};stroke-width:1;stroke-linecap:square;stroke-linejoin:miter`;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="32" height="32" style="fill:${colour}${line ? `;${stroke}` : ""}">` +
      `<style>.ri-l{${stroke}}.ri-v{fill:none;stroke:${colour};stroke-width:1;stroke-dasharray:1.5 1}.ri-fl{fill-opacity:.32}.ri-fd{fill-opacity:.9}</style>${body}</svg>`;
    img = new Image();
    img.onload = redraw;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    pictures.set(key, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

/** The page's colours and faces at `el`, as they are now (the theme and the app's accent change them). */
export function inkOf(el: Element) {
  const css = getComputedStyle(el),
    v = (token: string) => css.getPropertyValue(token).trim(),
    muted = v("--text-muted"),
    tones = new Map<string, string>();
  return {
    v,
    muted,
    text: v("--text"),
    raised: v("--surface-raised"),
    sunken: v("--surface-sunken"),
    /** A file type's colour. */
    tone: (t?: string) => {
      if (!t) return muted;
      let c = tones.get(t);
      if (!c) tones.set(t, (c = v(`--file-${t}`) || muted));
      return c;
    },
    /** A token's size in px. */
    size: (token: string, or: number) => parseFloat(v(token)) || or,
    face: v("--font-sans") || "sans-serif",
  };
}
export type Ink = ReturnType<typeof inkOf>;

/** A file's dot, in the layout's units: `k` is the zoom (an icon too small to read stays out, just the disc), `far`
 *  says it isn't what the pointer is about, `ring` that it is the open note. */
export function drawDot(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  g: GraphNode,
  at: { x: number; y: number; r: number },
  o: { k: number; far: boolean; ring: boolean; redraw: () => void },
) {
  const { x, y, r } = at,
    colour = g.missing ? ink.muted : ink.tone(g.tone);
  ctx.globalAlpha = o.far ? 0.2 : 1;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = g.missing ? ink.sunken : ink.raised;
  ctx.fill();
  if (!g.missing) {
    ctx.globalAlpha *= 0.16;
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.globalAlpha = o.far ? 0.2 : 1;
  }
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = g.missing ? ink.v("--line-strong") : colour;
  ctx.setLineDash(g.missing ? [3, 2] : []);
  ctx.stroke();
  ctx.setLineDash([]);
  if (o.ring) drawRing(ctx, ink, at);
  const s = r * 1.1,
    img = g.icon && s * o.k >= 6 ? picture(g.icon, colour, o.redraw) : null;
  if (img) ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
}

/** The open note's ring: `strong` round a dot that is only a point, where a soft one would be missed. */
export function drawRing(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  { x, y, r }: { x: number; y: number; r: number },
  strong = false,
) {
  ctx.lineWidth = 3;
  ctx.strokeStyle = ink.sunken;
  ctx.beginPath();
  ctx.arc(x, y, r + 1.5, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink.v(strong ? "--accent" : "--accent-select");
  ctx.beginPath();
  ctx.arc(x, y, r + 4, 0, 2 * Math.PI);
  ctx.stroke();
}
