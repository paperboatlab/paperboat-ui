// A board's picture and where the words around it stand (Pinout.tsx): each name outside the board, on the side its pins
// are nearest to, moved aside where two would touch. Where the names over or under the board don't fit side by side over
// their pins, that side is written turned, each reading upwards. Pure; test/pinout.test.ts.

/** A side of the board. */
export type PinoutSide = "top" | "bottom" | "left" | "right";
type At = [number, number];

/** The colours and letters a shape is drawn in, by what the board's file calls it. */
type Body = "board" | "metal" | "dark" | "chip" | "header";
/** A path, a rectangle or a text of a board's picture. */
export type PinoutShape =
  | { path: string; look: Body }
  | { rect: [number, number, number, number]; round?: number; look: Body }
  | { text: string; at: At; align?: "start" | "middle" | "end"; look: "name" | "part" | "small" };

/** The middle of a pin's pad and what the board prints there (absent: the pin's name). A pin may be there twice (GND). */
export type PinoutPin = { pin: string; text?: string; at: At };

/** A board as it is drawn: x to the right and y down from its top left corner; five units to a millimetre read well. */
export type PinoutPicture = {
  size: At;
  /** Its power light. */
  light?: At;
  shapes: readonly PinoutShape[];
  pins: readonly PinoutPin[];
};

/** A name at a pin: whose it is (the pins of one `id` on a side share one name) and what is written. */
export type PinoutName = { pin: string; id: string; name: string };

/** The edge of a board of this size that a point is nearest to. */
export function sideOf([x, y]: At, [w, h]: At): PinoutSide {
  const off: Record<PinoutSide, number> = { top: y, bottom: h - y, left: x, right: w - x };
  return (Object.keys(off) as PinoutSide[]).reduce((a, b) => (off[b] < off[a] ? b : a));
}

/**
 * Where words of these sizes go along a line from `lo` to `hi`, each as near as it can to where it would stand (`at`,
 * in order): pushed apart, pulled back from the end, and half of the first push given back, so that the row stands over
 * its pins. A row longer than the line passes it by as much at both ends.
 */
export function spread(wanted: readonly { at: number; size: number }[], lo: number, hi: number): number[] {
  const out = wanted.map((w) => w.at);
  const over = Math.max(0, wanted.reduce((a, w) => a + w.size, 0) - (hi - lo)) / 2;
  let end = lo - over;
  for (const [i, { size }] of wanted.entries()) {
    out[i] = Math.max(out[i], end + size / 2);
    end = out[i] + size / 2;
  }
  end = hi + over;
  for (let i = wanted.length - 1; i >= 0; i--) {
    out[i] = Math.min(out[i], end - wanted[i].size / 2);
    end = out[i] - wanted[i].size / 2;
  }
  if (!wanted.length) return out;
  const pushed = out.reduce((a, v, i) => a + v - wanted[i].at, 0) / out.length;
  const back = Math.max(0, Math.min(pushed, out[0] - wanted[0].size / 2 - lo + over));
  return out.map((v) => v - back);
}

/** How long a name is as written, near enough, and with the room it keeps around it. */
const letters = (text: string) => text.length * 6.1;
const wide = (text: string) => letters(text) + 12;
const across = (side: PinoutSide) => side === "top" || side === "bottom";

/** What a turned name takes along the board's edge: one line, less than pins are apart. */
export const LINE = 12.5;
/** The most letters a turned name is written with. */
const MOST = 24;
/** How far aside of its pins a level name may stand: further, and its wire, which rises 11 there, runs flat. */
const ASIDE = 22;

/**
 * A name at one side of the board, and where its pins there are. `text`: the whole name; `shown`: as written, cut short
 * where a turned one is very long. `x`, `y`: where it stands, a turned one's end next to the board.
 */
export type PlacedName = {
  id: string;
  text: string;
  shown: string;
  turned: boolean;
  side: PinoutSide;
  pins: At[];
  mid: number;
  x: number;
  y: number;
};

export type Layout = {
  /** The drawing's box: left, top, width, height. */
  box: [number, number, number, number];
  names: PlacedName[];
};

/** Room round a drawing without names, for the board's outline. */
const EDGE = 1;

/** The box the picture takes and each name in it. Without `names` (not an empty list) the box is the board's own. */
export function layout(picture: PinoutPicture, used?: readonly PinoutName[]): Layout {
  const [w, h] = picture.size;
  const rects = picture.shapes.flatMap((s) => ("rect" in s ? [s.rect] : []));
  // how far the board's parts reach: a connector may stick out
  const reach = {
    left: Math.min(0, ...rects.map((r) => r[0])),
    right: Math.max(w, ...rects.map((r) => r[0] + r[2])),
    top: Math.min(0, ...rects.map((r) => r[1])),
    bottom: Math.max(h, ...rects.map((r) => r[1] + r[3])),
  };
  if (!used) {
    const { left, right, top, bottom } = reach;
    return { box: [left - EDGE, top - EDGE, right - left + 2 * EDGE, bottom - top + 2 * EDGE], names: [] };
  }
  const uses = new Map(used.map((u) => [u.pin, u]));
  const names: PlacedName[] = [];
  for (const { pin, at } of picture.pins) {
    const use = uses.get(pin);
    if (!use) continue;
    const side = sideOf(at, picture.size);
    const name = names.find((n) => n.id === use.id && n.side === side);
    if (name) name.pins.push(at);
    else
      names.push({
        id: use.id,
        text: use.name,
        shown: use.name,
        turned: false,
        side,
        pins: [at],
        mid: 0,
        x: 0,
        y: 0,
      });
  }
  for (const name of names)
    name.mid = name.pins.reduce((a, p) => a + p[across(name.side) ? 0 : 1], 0) / name.pins.length;
  const widest = (side: PinoutSide) => Math.max(0, ...names.filter((n) => n.side === side).map((n) => wide(n.text)));
  const left = widest("left") ? reach.left - 24 - widest("left") : reach.left - 4;
  const right = widest("right") ? reach.right + 24 + widest("right") : reach.right + 6;
  // side by side, each in the order its names stand: where two wires cross, the later one lies on top
  const rows = (["top", "bottom", "left", "right"] as const).map((side) =>
    names.filter((n) => n.side === side).sort((a, b) => a.mid - b.mid),
  );
  for (const row of rows) {
    if (!row.length) continue;
    const { side } = row[0];
    const along = (size: (n: PlacedName) => number, lo: number, hi: number) =>
      spread(
        row.map((n) => ({ at: n.mid, size: size(n) })),
        lo,
        hi,
      );
    // level names go as far past the board as they need to stand over their pins: the box grows with them
    const level = across(side) ? along((n) => wide(n.text), -Infinity, Infinity) : along(() => 14, -28, h + 28);
    const turned = across(side) && level.some((x, i) => Math.abs(x - row[i].mid) > ASIDE);
    const places = turned ? along(() => LINE, left + 6, right - 3) : level;
    for (const [i, name] of row.entries()) {
      name.turned = turned;
      if (turned && name.text.length > MOST) name.shown = `${name.text.slice(0, MOST - 1).trimEnd()}…`;
      name.x = across(side) ? places[i] : side === "left" ? reach.left - 20 : reach.right + 20;
      name.y = side === "top" ? (turned ? -12 : -20) : side === "bottom" ? h + (turned ? 12 : 28) : places[i];
    }
  }
  // the box, from the names where they stand: as wide and as high as they need, so that none is cut. With one side
  // turned, the other keeps no room where nothing stands: the drawing takes the height it can get
  const tall = names.some((n) => n.turned);
  const [over, under] = rows.map((row) => tall && !row.length);
  let [x0, y0, x1, y1] = [left, over ? reach.top - 6 : -34, right, under ? reach.bottom + 6 : h + 34];
  for (const { side, shown, turned, x, y } of rows.flat()) {
    if (turned) {
      [x0, x1] = [Math.min(x0, x - LINE / 2 - 2), Math.max(x1, x + LINE / 2 + 2)];
      if (side === "top") y0 = Math.min(y0, y - wide(shown));
      else y1 = Math.max(y1, y + wide(shown));
      continue;
    }
    const from = x - (side === "left" ? wide(shown) : side === "right" ? 0 : wide(shown) / 2);
    [x0, x1] = [Math.min(x0, from), Math.max(x1, from + wide(shown))];
    if (!across(side)) [y0, y1] = [Math.min(y0, y - 10), Math.max(y1, y + 10)];
  }
  return { box: [x0, y0, x1 - x0, y1 - y0], names: rows.flat() };
}

/** The box a board takes drawn without names, one unit a px: what something that draws it at its own size must hold. */
export function pinoutSize(picture: PinoutPicture): { width: number; height: number } {
  const [, , width, height] = layout(picture).box;
  return { width, height };
}

/**
 * The wires from a name to each of its pins: out of the board first, then to the name. Each ends at its own
 * name: the ends keep the pins' order, drawn together where the pins are further apart than the name is long, or at a
 * side of the board than it is high.
 */
export function wires(name: PlacedName, [w, h]: At): string[] {
  const along = across(name.side) ? 0 : 1;
  const half = name.turned ? LINE / 2 - 1 : across(name.side) ? letters(name.text) / 2 : 6;
  const held = Math.min(1, half / Math.max(...name.pins.map((p) => Math.abs(p[along] - name.mid))));
  return name.pins.map((pin) => {
    const [x, y] = pin;
    const off = (pin[along] - name.mid) * held || 0;
    if (name.side === "top") return `M${x} ${y - 0.5}V-4L${name.x + off} ${name.y + (name.turned ? 3 : 5)}`;
    if (name.side === "bottom") return `M${x} ${y + 0.5}V${h + 4}L${name.x + off} ${name.y - (name.turned ? 3 : 12)}`;
    if (name.side === "left") return `M${x - 0.5} ${y}H-4L${name.x + 4} ${name.y + off}`;
    return `M${x + 0.5} ${y}H${w + 4}L${name.x - 4} ${name.y + off}`;
  });
}
