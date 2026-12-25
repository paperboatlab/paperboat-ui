// A link as a QR code, for a page (SVG) and for a terminal (half blocks), in plain JavaScript (its types are qr.d.ts):
// no React, no DOM, so a Node program imports it too (`@paperboatlab/ui/qr`). Error correction M, the smallest version
// that holds the text. The text is a link: ASCII.
import qrcode from "qrcode-generator";

/** The code's modules, row by row, `true` for a dark one. No quiet zone. */
export function qrModules(text) {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const n = code.getModuleCount();
  return Array.from({ length: n }, (_, row) => Array.from({ length: n }, (_, col) => code.isDark(row, col)));
}

/** The dark modules as one SVG path, a module a unit, and the view box with `quiet` modules of light around them. */
export function qrSvg(text, quiet = 2) {
  const rows = qrModules(text);
  let path = "";
  for (let row = 0; row < rows.length; row++)
    for (let col = 0; col < rows.length; col++) if (rows[row][col]) path += `M${col} ${row}h1v1h-1z`;
  const side = rows.length + 2 * quiet;
  return { path, side, viewBox: `${-quiet} ${-quiet} ${side} ${side}` };
}

/**
 * The code as lines for a terminal, two rows of modules to a line. With `color`, black on white whatever the terminal's
 * own colours are; without it the light modules are drawn in the text colour, which reads right on a dark terminal.
 */
export function qrBlocks(text, { quiet = 2, color = true } = {}) {
  const rows = qrModules(text);
  const side = rows.length + 2 * quiet;
  const drawn = (row, col) => (rows[row - quiet]?.[col - quiet] === true) === color;
  const lines = [];
  for (let row = 0; row < side; row += 2) {
    let line = "";
    for (let col = 0; col < side; col++) {
      const top = drawn(row, col),
        bottom = row + 1 < side ? drawn(row + 1, col) : color === false;
      line += top ? (bottom ? "█" : "▀") : bottom ? "▄" : " ";
    }
    lines.push(color ? `\u001b[30;107m${line}\u001b[0m` : line);
  }
  return lines.join("\n");
}
