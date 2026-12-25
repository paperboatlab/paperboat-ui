// The QR code (@paperboatlab/ui/qr) as a second reader, jsQR, reads it: the modules drawn as pixels, the SVG's path
// and the terminal's half blocks, each with its quiet zone.
import assert from "node:assert/strict";
import { test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import jsQR from "jsqr";
import { qrBlocks, qrModules, qrSvg } from "../src/qr.js";

const links = [
  "https://furuta-lab.example.ts.net/join#ABCD-EFGH-JKMN",
  "http://server.local:30470/join#2345-6789-WXYZ",
  `https://${"long-hub-name-".repeat(4)}lab.tail0000.ts.net/join#QRST-VWXY-Z234`,
  "https://a.ts.net/join#AAAA-AAAA-AAAA",
];

/** Pixels of a code whose light and dark modules `dark(x, y)` says, `side` modules wide with its quiet zone in it. */
function read(side: number, dark: (x: number, y: number) => boolean, scale = 4): string | undefined {
  const width = side * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 0; y < width; y++)
    for (let x = 0; x < width; x++)
      if (dark(Math.floor(x / scale), Math.floor(y / scale)))
        pixels.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return jsQR(pixels, width, width, { inversionAttempts: "dontInvert" })?.data; // dark on light only
}

test("the modules read back, with four modules of quiet zone as the standard asks and with our two", () => {
  for (const link of links) {
    const rows = qrModules(link);
    assert.equal(rows.length, rows[0]?.length);
    for (const quiet of [4, 2])
      assert.equal(
        read(rows.length + 2 * quiet, (x, y) => rows[y - quiet]?.[x - quiet] === true),
        link,
        `quiet ${quiet}`,
      );
  }
});

test("the SVG path draws the same modules inside its view box", () => {
  for (const link of links) {
    const { path, side, viewBox } = qrSvg(link);
    assert.equal(viewBox, `-2 -2 ${side} ${side}`);
    const cells = new Set([...path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map(([, x, y]) => `${x},${y}`));
    assert.equal(
      read(side, (x, y) => cells.has(`${x - 2},${y - 2}`)),
      link,
    );
    // the reader is strict about which is dark: the same code light on dark isn't read
    assert.equal(
      read(side, (x, y) => !cells.has(`${x - 2},${y - 2}`)),
      undefined,
    );
  }
});

/** The dots of the half-block lines: what is painted, two rows to a line. */
function painted(text: string): boolean[][] {
  return text.split("\n").flatMap((line) => {
    const chars = [...stripVTControlCharacters(line)];
    return [chars.map((c) => c === "█" || c === "▀"), chars.map((c) => c === "█" || c === "▄")];
  });
}

test("the terminal's half blocks read back: black on white, and without colour on a dark terminal", () => {
  for (const link of links) {
    const coloured = qrBlocks(link);
    assert.ok(coloured.split("\n").every((l) => l.startsWith("\u001b[30;107m") && l.endsWith("\u001b[0m")));
    const black = painted(coloured);
    const side = black[0]!.length;
    assert.equal(
      read(side, (x, y) => black[y]?.[x] === true),
      link,
    );

    const plain = qrBlocks(link, { color: false });
    assert.ok(!plain.includes("\u001b"));
    const light = painted(plain); // a dark terminal draws them light
    assert.equal(
      read(side, (x, y) => light[y]?.[x] !== true && y < light.length && y < side),
      link,
    );
  }
});
