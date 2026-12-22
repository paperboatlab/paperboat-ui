// The notch (paperboat-ui#119): where it sits in a bay, the outline that joins the frame, its idle timer, and what it
// does with the keys, the pointer and focus.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import {
  NOTCH_CLEAR,
  NOTCH_PAD,
  NOTCH_SIDE,
  NOTCH_SIZE,
  notchControl,
  notchGeometry,
  notchPath,
  notchTimer,
} from "../src/runtimes/notchModel.ts";

const f = NOTCH_SIZE.fillet,
  side = NOTCH_SIDE + NOTCH_CLEAR;

test("at rest a 132×28 stadium in the middle; open, its content's box, centred", () => {
  const g = notchGeometry({ width: 1076, height: 830, content: [520, 40] });
  assert.deepEqual(g.rest, { x: 472, w: 132, h: 28, r: 14 });
  assert.deepEqual(g.open, { x: 278, w: 520, h: 40, r: 20 });
  assert.deepEqual(g.tall, { x: 472, w: 132, h: 40, r: 20 }); // the step: rises first, then widens
  assert.equal(g.height, 42); // the open rise, the bay's border, and the px the fill closes in
  assert.deepEqual(g.room, { x: side + f, w: 1076 - 2 * (side + f) });
  assert.deepEqual(g.yields, []);
  // before the content is measured: size.open; never narrower than at rest
  assert.equal(notchGeometry({ width: 1076, height: 830 }).open.w, 560);
  assert.equal(notchGeometry({ width: 1076, height: 830, content: [60, 40] }).open.w, 132);
});

test("its fillets keep clear of the bay's corners, so of a card's rounded foot, and never land on it (#120 review 4, re-review 3)", () => {
  // Simplicial at 960×600: the bay 596 wide, its corner 27 (a card's 12, the gutter's 14, the border)
  const g = notchGeometry({ width: 596, height: 530, content: [900, 40] });
  assert.equal(g.open.x - f, NOTCH_SIDE + NOTCH_CLEAR);
  assert.equal(g.open.x + g.open.w + f, 596 - NOTCH_SIDE - NOTCH_CLEAR);
  assert.equal(notchGeometry({ width: 596, height: 530, side: 40, content: [900, 40] }).open.x - f, 40 + NOTCH_CLEAR);
});

test("it fits its content to the room, never past it nor taller than its size: what doesn't fit scrolls inside (#120 review 5, re-review 3)", () => {
  // 960×600 at 125 %: the canvas tools leave the notch a narrow room
  const tools = { x: 27, y: 400, w: 110, h: 24 };
  const narrow = notchGeometry({ width: 476, height: 440, avoid: [tools], content: [200, 40] });
  assert.equal(narrow.room.x, tools.x + tools.w + 6 + f);
  assert.equal(narrow.room.w, 476 - side - f - narrow.room.x);
  assert.equal(narrow.open.w, 200);
  assert.ok(narrow.open.x >= narrow.room.x && narrow.open.x + narrow.open.w <= narrow.room.x + narrow.room.w);
  // a content box wider than the room is held to it (it scrolls inside), and its height never raises the notch
  const held = notchGeometry({ width: 476, height: 440, avoid: [tools], content: [309, 76] });
  assert.equal(held.open.w, held.room.w);
  assert.equal(held.open.h, NOTCH_SIZE.open[1]);
  assert.equal(held.height, NOTCH_SIZE.open[1] + 2);
});

test("it never covers what it avoids: the canvas tools narrow its room, a yielding minimap steps aside", () => {
  // Simplicial at 960 px: the bay 596×530; the canvas tools and the minimap 12 px over the Flow panel's foot
  const tools = { x: 27, y: 479, w: 110, h: 24 },
    minimap = { x: 408, y: 403, w: 160, h: 100, yieldTo: true };
  const g = notchGeometry({ width: 596, height: 530, avoid: [tools, minimap], content: [380, 40] });
  assert.ok(g.open.x - f >= tools.x + tools.w + 6, "clear of the tools");
  assert.ok(g.rest.x >= tools.x + tools.w, "the rest shape too");
  assert.deepEqual(g.yields, [1]);
  // at 1440 px the minimap is out of the way: nothing yields
  assert.deepEqual(
    notchGeometry({
      width: 1076,
      height: 830,
      avoid: [tools, { x: 888, y: 703, w: 160, h: 100, yieldTo: true }],
      content: [520, 40],
    }).yields,
    [],
  );
  // something outside the notch's band (high in the bay) doesn't count
  assert.equal(notchGeometry({ width: 1076, height: 830, avoid: [{ x: 300, y: 10, w: 400, h: 50 }] }).open.w, 560);
  // one on the right that may not yield narrows it from the right
  const right = notchGeometry({ width: 1076, height: 830, avoid: [{ x: 700, y: 790, w: 300, h: 30 }] });
  assert.ok(right.open.x + right.open.w + f <= 700 - 6);
});

test("the top edge counts what reaches into the band from the top", () => {
  const at = { x: 20, y: 0, w: 300, h: 30 };
  assert.ok(notchGeometry({ width: 1076, height: 830, avoid: [at], edge: "top" }).open.x >= 320);
  assert.equal(notchGeometry({ width: 1076, height: 830, avoid: [at] }).open.x, 258); // at the bottom it doesn't
});

test("the outline leaves the bay's edge in fillets and is the same commands at every size (so CSS can morph it)", () => {
  const g = notchGeometry({ width: 1076, height: 830 });
  const rest = notchPath(g.height, g.rest, 8, false),
    open = notchPath(g.height, g.open, 8, false);
  const cmds = (d: string) => d.replace(/[-\d.]+/g, "").replace(/\s+/g, " ");
  assert.equal(cmds(rest), cmds(open));
  assert.match(rest, /^M 464 41\.5 A 8 8 0 0 0 472 33\.5 /); // from the border's middle line, a fillet up
  assert.match(rest, / 612 41\.5$/); // and back down to it past the right side
  assert.match(
    notchPath(g.height, g.rest, 8, true),
    /L 612 43 L 464 43 Z$/,
    "the fill closes under the bay's border, hiding it",
  );
  assert.match(rest, / L 472 27 A 14 14 0 0 1 486 13 /, "the top 28 px over the bay's inner edge, round");
});

test("it closes once idle, and waits again while busy", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let closed = 0,
      busy = false;
    const t = notchTimer(
      2500,
      () => closed++,
      () => busy,
    );
    t.arm();
    mock.timers.tick(2400);
    t.arm(); // the pointer came back and left again: the wait starts over
    mock.timers.tick(2400);
    assert.equal(closed, 0);
    busy = true; // a menu in it is open
    mock.timers.tick(200);
    assert.equal(closed, 0);
    busy = false;
    mock.timers.tick(2500);
    assert.equal(closed, 1);
    t.arm();
    t.cancel();
    mock.timers.tick(5000);
    assert.equal(closed, 1);
  } finally {
    mock.timers.reset();
  }
});

/** A notch's controller over a pretend page: what is open, where focus is, how often the timer was armed. */
function page() {
  const s = { open: false, focus: "page" as string, armed: 0, gone: new Set<string>() };
  const inside = () => s.focus === "key" || s.focus.startsWith("content");
  const c = notchControl<string>({
    set: (o) => {
      s.open = o;
    },
    isOpen: () => s.open,
    timer: {
      arm: () => {
        s.armed++;
      },
    },
    focus: {
      inside,
      toContent: () => {
        s.focus = "content:first enabled";
      },
      toKey: () => {
        s.focus = "key";
      },
      to: (el) => (s.gone.has(el) ? false : ((s.focus = el), true)),
    },
  });
  // the component's own wiring: an open or a close runs opened or closed after it
  const run = (fn: () => unknown) => {
    const was = s.open;
    const out = fn();
    if (s.open !== was) (s.open ? c.opened : c.closed)();
    return out;
  };
  return { s, c, run };
}

test("the key at rest opens it on Enter, Space or a click, with focus in (#120 review 1)", () => {
  const { s, c, run } = page();
  s.focus = "key";
  run(() => c.key());
  assert.equal(s.open, true);
  assert.equal(s.focus, "content:first enabled");
  assert.ok(s.armed > 0);
});

test("the shortcut opens it with focus in, and closing it gives focus back where it came from (#120 review 2)", () => {
  const { s, c, run } = page();
  s.focus = "canvas tools";
  run(() => c.shortcut());
  c.focusIn("canvas tools", false); // focus moved in from there
  assert.deepEqual([s.open, s.focus], [true, "content:first enabled"]);
  run(() => c.shortcut());
  assert.deepEqual([s.open, s.focus], [false, "canvas tools"]);
  // where it came from is gone: its key
  s.focus = "page";
  run(() => c.shortcut());
  c.focusIn("a block's field", false);
  s.gone.add("a block's field");
  run(() => c.shortcut());
  assert.equal(s.focus, "key");
});

test("every opening arms the idle timer, from the app's open or openOn too (#120 review 3)", () => {
  const { s, c } = page();
  s.open = true; // the app opened it (controlled), or openOn did
  c.opened();
  assert.equal(s.armed, 1);
});

test("Esc closes it when it is open and says so, focus to its key; closed, it leaves Esc to the page (#211 review 4)", () => {
  const { s, c, run } = page();
  assert.equal(c.escape(), false, "closed: a run's Esc stops the run");
  s.open = true; // open by hover, focus on the page
  assert.equal(
    run(() => c.escape()),
    true,
  );
  assert.equal(s.open, false);
  assert.equal(s.focus, "page", "focus that wasn't in it stays");
  run(() => c.shortcut());
  c.focusIn("page", false);
  assert.equal(
    run(() => c.escape()),
    true,
  );
  assert.equal(s.focus, "key", "focus that was in it goes to its key");
  c.focusIn("key", true); // the key's own focus, handed back: no reopening
  assert.equal(s.open, false);
});

test("Tab to its key opens it and moves on in; leaving and coming back does it again", () => {
  const { s, c } = page();
  s.focus = "key";
  c.focusIn("canvas tools", true);
  assert.deepEqual([s.open, s.focus], [true, "content:first enabled"]);
  s.open = false;
  s.focus = "key";
  c.focusOut();
  c.focusIn("canvas tools", true);
  assert.equal(s.open, true);
});

test("at rest it grows with its key's words and no further than its room", () => {
  const wide = notchGeometry({ width: 660, height: 790, peekWidth: 160 });
  assert.equal(wide.rest.w, 160 + 2 * NOTCH_PAD);
  assert.equal(wide.rest.x, (660 - wide.rest.w) / 2);
  assert.equal(wide.tall.w, wide.rest.w);
  // open, never narrower than it rests
  assert.equal(notchGeometry({ width: 660, height: 790, peekWidth: 160, content: [60, 40] }).open.w, wide.rest.w);
  // a short key keeps the stadium's own width
  assert.equal(notchGeometry({ width: 660, height: 790, peekWidth: 40 }).rest.w, NOTCH_SIZE.rest[0]);
  const narrow = notchGeometry({ width: 260, height: 400, peekWidth: 400 });
  assert.equal(narrow.rest.w, narrow.room.w);
  assert.equal(narrow.rest.x, narrow.room.x);
});
