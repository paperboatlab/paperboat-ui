// The TUI's spinner (REBRAND "spinner", logogen/src/glyphs.py): the same blintz turn as Spinner, as a font. Imports
// nothing: a terminal app takes it from `@paperboatlab/ui/glyphs` without React (paperboat-ui#170).
/** The TUI's spinner: Paperboat Glyphs U+E000–E007 in this order, one frame every 120 ms. */
export const GLYPH_FRAMES = [0, 1, 2, 3, 4, 5, 5, 6, 7].map((i) => String.fromCodePoint(0xe000 + i));
/** Where the terminal can't map the font. */
export const GLYPH_FALLBACK = ["■", "◩", "◪", "◆", "◈"];
export const GLYPH_FRAME_MS = 120;

/** The spinner at `frame` (one every GLYPH_FRAME_MS): a glyph where the font shows, else the fallback, which turns a
 *  third as fast. */
export const glyphFrame = (frame: number, glyphs: boolean) =>
  glyphs ? GLYPH_FRAMES[frame % GLYPH_FRAMES.length] : GLYPH_FALLBACK[Math.floor(frame / 3) % GLYPH_FALLBACK.length];
