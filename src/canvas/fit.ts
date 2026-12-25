// Text on a plate: a block's sign, the words of its icon, its ports' names and its key. A plate is also drawn where
// no browser can measure (a guide's pictures, a test), so a width comes from the letters: in the mono face each is
// 0.6 of the size, in the sans face a little less on average.

const LETTER = { mono: 0.6, sans: 0.56 };

/** How wide `text` is at `size`, both in px. */
export const textWidth = (text: string, size: number, font: keyof typeof LETTER = "mono") =>
  [...text].length * size * LETTER[font];

/** The smallest a sign is drawn, in px; what is still too long is cut. */
const LEAST = 10;

/**
 * `text` and the size it fits `room` px in: `size` at most. A sum that is too long loses the spaces round its signs
 * first; a text too long for the smallest size is cut, with an ellipsis.
 */
export function fitText(
  text: string,
  room: number,
  size: number,
  font: keyof typeof LETTER = "mono",
): { text: string; size: number } {
  const fits = (t: string) => (size * room) / Math.max(textWidth(t, size, font), 1);
  const short = fits(text) < size ? text.replace(/ ([+−]) /g, "$1") : text;
  const fit = fits(short);
  if (fit >= size) return { text: short, size };
  if (fit >= Math.min(LEAST, size)) return { text: short, size: Math.floor(fit * 2) / 2 };
  const least = Math.min(LEAST, size);
  const letters = Math.max(1, Math.floor(room / textWidth("m", least, font)) - 1);
  return { text: `${[...short].slice(0, letters).join("").trimEnd()}…`, size: least };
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
