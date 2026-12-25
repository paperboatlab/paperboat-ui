// Text on a plate: a block's sign, the words of its icon, its ports' names and its key. A plate is also drawn where
// no browser can measure (a guide's pictures, a test), so a width comes from the letters: in the mono face each is
// 0.6 of the size, in the sans face (Schibsted Grotesk) by its shape.

type Face = "mono" | "sans";
/** The sans face's letters by width, measured in a browser; every other letter and digit is 0.57. */
const SANS: [string, number][] = [
  ["iljI| .,:;!'·", 0.28],
  ['ftr1()[]{}"', 0.36],
  ["*/\\“”_-", 0.47],
  ["ABCDEFJKLPRSTUVXYZ&#+<=>~^−×", 0.68],
  ["GHNOQ…", 0.77],
  ["w", 0.82],
  ["WMm%@", 0.95],
];
const letter = (c: string) => SANS.find(([letters]) => letters.includes(c))?.[1] ?? 0.57;

/** How wide `text` is at `size`, both in px. */
export const textWidth = (text: string, size: number, font: Face = "mono") =>
  size * [...text].reduce((w, c) => w + (font === "mono" ? 0.6 : letter(c)), 0);

/** The smallest a sign is drawn, in px; what is still too long is cut. */
const LEAST = 10;

/**
 * `text` and the size it fits `room` px in: `size` at most. A sum that is too long loses the spaces round its signs
 * first; a text too long for the smallest size is cut, with an ellipsis.
 */
export function fitText(text: string, room: number, size: number, font: Face = "mono"): { text: string; size: number } {
  const fits = (t: string) => (size * room) / Math.max(textWidth(t, size, font), 1);
  const short = fits(text) < size ? text.replace(/ ([+−]) /g, "$1") : text;
  const fit = fits(short);
  if (fit >= size) return { text: short, size };
  if (fit >= Math.min(LEAST, size)) return { text: short, size: Math.floor(fit * 2) / 2 };
  const least = Math.min(LEAST, size);
  return { text: cutText(short, room, least, font), size: least };
}

/** `text` cut to `room` px at `size`, an ellipsis for what is gone; at least its first letter. */
export function cutText(text: string, room: number, size: number, font: Face = "mono"): string {
  if (textWidth(text, size, font) <= room) return text;
  const letters = [...text];
  while (letters.length > 1 && textWidth(`${letters.join("").trimEnd()}…`, size, font) > room) letters.pop();
  return `${letters.join("").trimEnd()}…`;
}

/** A port's name beside its dot: whole up to eight letters. */
export const portName = (id: string) => ([...id].length > 8 ? `${[...id].slice(0, 7).join("")}…` : id);

const KEYS: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
  Delete: "Del",
  Insert: "Ins",
  PageUp: "PgUp",
  PageDown: "PgDn",
  Backspace: "Back",
  CapsLock: "Caps",
  ShiftLeft: "Shift",
  ShiftRight: "RShift",
  AltLeft: "Alt",
  AltRight: "AltGr",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
};

/** A key as its cap says it, from its KeyboardEvent.code: "W" for KeyW, "↑" for ArrowUp; another name as it is. */
export const keyCap = (code: string) =>
  KEYS[code] ?? code.replace(/^(?:Key([A-Z])|Digit(\d)|Numpad(\d))$/, (_, k, d, n) => k ?? d ?? `Num${n}`);
