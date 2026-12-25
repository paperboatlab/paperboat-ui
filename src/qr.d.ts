// The types of qr.js (`@paperboatlab/ui/qr`): a link as a QR code, for a page and for a terminal.

/** The code's modules, row by row, `true` for a dark one. No quiet zone. */
export declare function qrModules(text: string): boolean[][];

/** The dark modules as one SVG path, a module a unit, and the view box with `quiet` modules (2) of light around them;
 *  `side` is the view box's width and height. Draw it black on white. */
export declare function qrSvg(text: string, quiet?: number): { path: string; side: number; viewBox: string };

/** The code as lines for a terminal (joined by newlines), two rows of modules to a line, in half blocks. With `color`
 *  (the default), black on white whatever the terminal's own colours are; `color: false` (no escape codes) draws the
 *  light modules in the text colour, which reads right on a dark terminal. */
export declare function qrBlocks(text: string, options?: { quiet?: number; color?: boolean }): string;
