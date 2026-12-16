// The colour wheel's pure half (ColorWheel.tsx draws it): a colour is `#rrggbb` outside and hue, strength (saturation)
// and brightness (value) inside. The wheel is hue round and strength out from the middle at full brightness, dimmed by
// the brightness, so the pixel under a press is the colour the press gives. Round trips are exact: 8-bit hex to
// hue/strength/brightness and back gives the same hex. No React, no DOM.

/** Hue in degrees (0 up to 360, clockwise from the top), strength and brightness from 0 to 1. */
export type Hsv = { h: number; s: number; v: number };

/** An arrow key's step on the wheel: degrees of hue, a share of the strength. */
/** What is shown for a colour that is none (and the colour of a page with no styles to read). */
export const BLACK = "#000000";
export const HUE_STEP = 4;
export const STRENGTH_STEP = 0.04;
/** A press on the middle of the wheel (within this share of its radius) is no hue: the strength is nought. */
export const CENTRE = 0.06;
/** Under this brightness a press on the wheel lifts it to full: a near-black wheel would give black wherever you press. */
export const DIM_FLOOR = 0.15;

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const byte = (x: number) => Math.round(clamp(x) * 255);
const two = (n: number) => n.toString(16).padStart(2, "0");

/**
 * A colour code as `#rrggbb` in lower case, or null. Six digits, with or without the `#`, in any case, with spaces round
 * it (a pasted code often has them). `short` also takes three (`#d92` is `#dd9922`): a typed code is read as it is
 * typed, where three digits are only the start of six.
 */
export function parseColor(text: string, short = false): string | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(text.trim());
  if (!m || (m[1].length === 3 && !short)) return null;
  const d = m[1].toLowerCase();
  return `#${d.length === 3 ? [...d].map((c) => c + c).join("") : d}`;
}

/** Whether what has been typed could still become a code with more typing: only hex digits, at most six. */
export const couldBeColor = (text: string): boolean => /^#?[0-9a-f]{0,6}$/i.test(text.trim());

/** Red, green and blue of a `#rrggbb`, each from 0 to 1. */
export const channels = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];

/** Hue, strength and brightness of a `#rrggbb`. A grey has no hue: 0. */
export function hsvOf(hex: string): Hsv {
  const [r, g, b] = channels(hex);
  const v = Math.max(r, g, b),
    d = v - Math.min(r, g, b);
  let h = 0;
  if (d) h = v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: v ? d / v : 0, v };
}

/** The `#rrggbb` of a hue, strength and brightness. */
export function hexOf({ h, s, v }: Hsv): string {
  const ch = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${two(byte(ch(5)))}${two(byte(ch(3)))}${two(byte(ch(1)))}`;
}

/**
 * What a press at (x, y) on the wheel gives, both from -1 to 1 across it with y up: the hue is the angle from the top,
 * the strength the distance from the middle (1 at its edge, and past it). Near the middle it is no hue: `h` is the one
 * given, so a grey keeps its hue for when the strength comes back.
 */
export function wheelAt(x: number, y: number, h: number): { h: number; s: number } {
  const s = Math.min(1, Math.hypot(x, y));
  if (s < CENTRE) return { h, s: 0 };
  return { h: ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360, s };
}

/** Where the handle sits on the wheel for a hue and strength: percents from its left and its top. */
export function handleAt(h: number, s: number): { left: number; top: number } {
  const a = (h * Math.PI) / 180;
  return { left: 50 + 50 * s * Math.sin(a), top: 50 - 50 * s * Math.cos(a) };
}

/** The wheel after an arrow key (`big`: five steps), or null for any other key: left and right turn the hue, up and down
 *  the strength. */
export function nudge(c: Hsv, key: string, big = false): Hsv | null {
  const n = big ? 5 : 1;
  switch (key) {
    case "ArrowLeft":
      return { ...c, h: (c.h - HUE_STEP * n + 360) % 360 };
    case "ArrowRight":
      return { ...c, h: (c.h + HUE_STEP * n) % 360 };
    case "ArrowUp":
      return { ...c, s: clamp(c.s + STRENGTH_STEP * n) };
    case "ArrowDown":
      return { ...c, s: clamp(c.s - STRENGTH_STEP * n) };
    default:
      return null;
  }
}

/** How light a colour is, from its luminance: a pale colour (white) and a dark one (black) need a keyline on a ground of
 *  their own kind; the rest stand on their own. */
export function colorTone(hex: string): "light" | "dark" | "mid" {
  const [r, g, b] = channels(hex).map((x) => (x <= 0.04 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return l > 0.8 ? "light" : l < 0.02 ? "dark" : "mid";
}
