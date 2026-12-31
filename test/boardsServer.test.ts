import "./ownFolders.ts";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { boardFile, type KeptBoard } from "../src/board/boardFile.js";
import { BoardChanged, BoardError, Boards } from "../src/boards-server.js";
import { type FigureCard, type FigurePin, figureFiles, readFigurePin } from "./boardApps.ts";

// A folder's Boards on disk (moved from Julix, paperboat-ui#378): kept a moment later and whole, listed, renamed and
// removed with what their pinned cards keep, a file that isn't a Board left as it is, changes made on an older revision
// refused, a failed write tried again, files changing under it, and nothing read or written outside its folder.

const { writeBoard } = figureFiles;
const APP = { files: figureFiles, readPin: readFigurePin, app: "Sketch" };
const FULL: KeptBoard<FigureCard> = {
  name: 'Compare "damping" — été\ttab\n\\ end 𝛉 \u0001',
  columns: 4,
  cards: [
    { id: "c1", kind: "figure", script: "sub dir/pendulum 1.jl", figure: 2, size: "XL", at: [0, 3] },
    { id: "c2", kind: "plot", script: "pendulum.jl", figure: 1, plot: 2, size: "S" },
    { id: "c3", kind: "variable", name: "θ", show: "table", size: "M", pinned: "2026-12-14T14:02:11Z" },
    { id: "ça va", kind: "variable", name: "ω'", size: "L", at: [2, 0] },
    { id: "c5", kind: "figure", script: "a.jl", figure: 1, size: "L", at: [0, 6], span: [3, 2] },
  ],
};

function setup(t: TestContext, gather = 20) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kit-boards-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, ".sketch", "boards");
  const boards = new Boards(dir, { ...APP, gather });
  t.after(() => boards.close());
  return { tmp, dir, boards };
}
/** What a pinned card keeps, told apart by its number. */
const pin = (value: number): FigurePin => ({ kind: "variable", time: "2026-12-14T14:02:11Z", value });
const file = (dir: string, name: string) => path.join(dir, `${name}.toml`);
const refuses = (fn: () => unknown, status: number, text?: RegExp) =>
  assert.throws(fn, (e: unknown) => e instanceof BoardError && e.status === status && (!text || text.test(e.message)));

/** The name a save of `file` writes beside it while the random bytes are all zero. */
const temporary = (file: string) => `${file}.${"00".repeat(8)}.tmp`;

test("kept, listed, read: a Board put is written once, a moment later, and listed with its file", async (t) => {
  const { dir, boards } = setup(t, 40);
  assert.deepEqual(boards.list(), { boards: [], bad: [], dir, scratch: false }); // no folder yet
  const put = boards.put("compare-damping", { name: "Compare damping", cards: [] });
  assert.deepEqual(put, {
    file: "compare-damping",
    board: { name: "Compare damping", columns: 6, cards: [] },
    rev: boards.revOf(put.board),
  });
  // a burst: the newest is the one written, and only when the wait is over
  boards.put("compare-damping", { name: "Compare damping", columns: 4, cards: [] });
  boards.put("compare-damping", { name: "Compare damping", columns: 3, cards: [] });
  assert.equal(fs.existsSync(dir), false);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(fs.readFileSync(file(dir, "compare-damping"), "utf8"), 'name = "Compare damping"\ncolumns = 3\n');
  assert.deepEqual(fs.readdirSync(dir), ["compare-damping.toml"]); // no temp file left
  // listing and reading write what is waiting first
  boards.put("b", FULL);
  boards.put("a", { name: "A", cards: [] });
  assert.deepEqual(
    boards.list().boards.map((b) => [b.file, b.board.name]),
    [
      ["a", "A"],
      ["b", FULL.name.trim()],
      ["compare-damping", "Compare damping"],
    ],
  );
  boards.put("a", { name: "A", columns: 2, cards: [] });
  assert.equal(boards.read("a").board.columns, 2);
  refuses(() => boards.read("nope"), 404, /No Board called nope/);
});

test("a Board that isn't one is refused (400), and a file that isn't a Board is reported and left exactly as it is", async (t) => {
  const { dir, boards } = setup(t);
  refuses(() => boards.put("x", { name: "" }), 400, /That isn't a Board: the Board: name must be text/);
  refuses(() => boards.put("x", null), 400, /isn't a Board/);
  refuses(() => boards.put("../x", { name: "X" }), 400, /can't be the name of a Board's file/);
  refuses(() => boards.put("a/b", { name: "X" }), 400, /can't be the name/);
  boards.put("good", { name: "Good", cards: [] });
  boards.flush();
  const broken = 'name = "Broken"\n[[card]]\nid = "a"\nkind = "chart"\n';
  const syntax = "name = \n";
  fs.writeFileSync(file(dir, "broken"), broken);
  fs.writeFileSync(file(dir, "syntax"), syntax);
  fs.writeFileSync(file(dir, ".hidden"), "name = 'x'\n");
  fs.writeFileSync(path.join(dir, "notes.txt"), "not a board");
  const listed = boards.list();
  assert.deepEqual(
    listed.boards.map((b) => b.file),
    ["good"],
  );
  assert.deepEqual(listed.bad, [
    { file: ".hidden", error: "the file's name can't be a Board's" },
    { file: "broken", error: "card 1: kind must be figure, plot, variable" },
    { file: "syntax", error: "line 1: a value is expected" },
  ]);
  // never written over: not a put, not a rename; the file is still what it was
  refuses(
    () => boards.put("broken", { name: "Mine", cards: [] }),
    409,
    /broken\.toml isn't a Board file \(card 1: kind/,
  );
  refuses(() => boards.rename("broken", "New name"), 409, /isn't a Board file/);
  boards.flush();
  assert.equal(fs.readFileSync(file(dir, "broken"), "utf8"), broken);
  assert.equal(fs.readFileSync(file(dir, "syntax"), "utf8"), syntax);
  // fixed by hand, it is a Board again, and a put replaces it
  fs.writeFileSync(file(dir, "broken"), 'name = "Fixed"\n');
  assert.equal(boards.read("broken").board.name, "Fixed");
  boards.put("broken", { name: "Fixed", columns: 2, cards: [] });
  boards.flush();
  assert.equal(fs.readFileSync(file(dir, "broken"), "utf8"), 'name = "Fixed"\ncolumns = 2\n');
});

test("a rename: the file is renamed, the name changed in it, the pinned data goes along; a taken name gets -2", (t) => {
  const { dir, boards } = setup(t);
  boards.put("compare-damping", FULL);
  boards.keepPinned("compare-damping", "c3", pin(1));
  boards.keepPinned("compare-damping", "ça va", pin(2));
  // while it still waits to be written: the rename writes it first
  const r = boards.rename("compare-damping", "Compare the damping");
  assert.deepEqual(r.file, "compare-the-damping");
  assert.equal(r.board.name, "Compare the damping");
  assert.deepEqual(r.board.cards, FULL.cards);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["compare-the-damping", "compare-the-damping.toml"]);
  assert.match(fs.readFileSync(file(dir, "compare-the-damping"), "utf8"), /^name = "Compare the damping"\n/);
  assert.deepEqual(boards.pinned("compare-the-damping", "c3"), pin(1));
  assert.deepEqual(boards.pinned("compare-the-damping", "ça va"), pin(2));
  assert.equal(boards.pinned("compare-damping", "c3"), undefined);
  // a name another Board's file has: the next free one
  boards.put("other", { name: "Other", cards: [] });
  assert.equal(boards.rename("other", "Compare the damping").file, "compare-the-damping-2");
  assert.equal(boards.rename("compare-the-damping-2", "Compare the damping").file, "compare-the-damping-2"); // itself
  // a name that only changes in capitals, or in what makes no difference to the file, stays in its file
  const same = boards.rename("compare-the-damping", "COMPARE THE DAMPING!");
  assert.deepEqual([same.file, same.board.name], ["compare-the-damping", "COMPARE THE DAMPING!"]);
  assert.deepEqual(fs.readdirSync(dir).sort(), [
    "compare-the-damping",
    "compare-the-damping-2.toml",
    "compare-the-damping.toml",
  ]);
  refuses(() => boards.rename("gone", "x"), 404);
  refuses(() => boards.rename("compare-the-damping", "   "), 400, /name must be text/);
  assert.equal(boards.read("compare-the-damping").board.name, "COMPARE THE DAMPING!"); // refused: unchanged
});

test("names with spaces and accents: a Board the app made, a file made by hand, each renamed and removed", (t) => {
  const { dir, boards } = setup(t);
  const made = boards.put(boardFile("Été à Zürich — 日本"), { name: "Été à Zürich — 日本", cards: [] });
  assert.equal(made.file, "été-à-zürich-日本");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file(dir, "My board é"), writeBoard({ name: "Mon tableau", columns: 6, cards: [] }));
  assert.deepEqual(
    boards.list().boards.map((b) => [b.file, b.board.name]),
    [
      ["été-à-zürich-日本", "Été à Zürich — 日本"],
      ["My board é", "Mon tableau"],
    ],
  );
  boards.put("My board é", { name: "Mon tableau", columns: 2, cards: [] });
  assert.equal(boards.read("My board é").board.columns, 2);
  assert.equal(boards.rename("My board é", "Café crème").file, "café-crème");
  boards.keepPinned("café-crème", "c1", pin(1));
  assert.equal(boards.rename("café-crème", "Thé").file, "thé");
  assert.deepEqual(boards.pinned("thé", "c1"), pin(1));
  boards.remove("thé");
  boards.remove("été-à-zürich-日本");
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("removed: the file and its pinned data go, and what waited is not written after it", async (t) => {
  const { dir, boards } = setup(t, 30);
  boards.put("x", { name: "X", cards: [] });
  boards.flush();
  boards.keepPinned("x", "c1", pin(1));
  boards.put("x", { name: "X", columns: 2, cards: [] }); // waiting
  boards.remove("x");
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(fs.readdirSync(dir), []);
  refuses(() => boards.remove("x"), 404, /No Board called x/);
  assert.equal(boards.pinned("x", "c1"), undefined);
  boards.keepPinned("y", "c1", pin(1));
  boards.keepPinned("y", "c1", undefined);
  assert.equal(boards.pinned("y", "c1"), undefined);
});

test("a pinned card's data is its own file, whatever the card's id holds", (t) => {
  const { dir, boards } = setup(t);
  boards.put("p", { name: "P", cards: [] });
  boards.flush();
  boards.keepPinned("p", "../../escape", pin(1));
  boards.keepPinned("p", "a b/ç", pin(2));
  assert.deepEqual(fs.readdirSync(path.join(dir, "p")).sort(), ["..%2F..%2Fescape.json", "a%20b%2F%C3%A7.json"]);
  assert.deepEqual(boards.pinned("p", "../../escape"), pin(1));
  assert.deepEqual(boards.pinned("p", "a b/ç"), pin(2));
  assert.equal(fs.existsSync(path.join(dir, "..", "..", "escape.json")), false);
  assert.deepEqual(boards.list().bad, []); // the folder beside the file isn't a Board
});

/** Whether the system has no file watch left to give (Linux allows a user 128 at once): the Boards are then read on
 *  demand only, and there is nothing to hear. */
function outOfWatches(dir: string) {
  try {
    fs.watch(dir).close();
    return false;
  } catch {
    return "no file watch left on this computer";
  }
}
/** The names `watch` reports, until `want` of them have come (or a second has passed). */
function heard(boards: Boards, floor: string) {
  const got: string[] = [];
  const w = boards.watch(floor, (files) => got.push(...files));
  const until = async (want: (got: string[]) => boolean) => {
    for (let i = 0; i < 100 && !want(got); i++) await new Promise((r) => setTimeout(r, 20));
    return got;
  };
  return { got, until, close: () => w.close() };
}

test("a Board's file changing on disk is heard: a write, a hand edit, a removal, a file made while no folder is", async (t) => {
  const { tmp, dir, boards } = setup(t);
  const none = outOfWatches(tmp);
  if (none) return t.skip(none);
  const floor = tmp; // `.sketch/boards` isn't there yet
  const h = heard(boards, floor);
  t.after(() => h.close());
  boards.put("first", { name: "First", cards: [] }); // makes the folder
  boards.flush();
  assert.deepEqual(await h.until((g) => g.includes("first")), ["first"]);
  h.got.length = 0;
  fs.writeFileSync(file(dir, "hand"), 'name = "By hand"\n');
  await h.until((g) => g.includes("hand"));
  assert.deepEqual([...new Set(h.got)], ["hand"]);
  h.got.length = 0;
  fs.rmSync(file(dir, "first"));
  assert.deepEqual([...new Set(await h.until((g) => g.includes("first")))], ["first"]);
  h.got.length = 0;
  // not a Board's file: a temp file, another kind of file
  fs.writeFileSync(path.join(dir, "notes.txt"), "x");
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(h.got, []);
  // the whole folder removed and made again, by someone else: still heard
  fs.rmSync(path.join(tmp, ".sketch"), { recursive: true });
  await new Promise((r) => setTimeout(r, 200));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file(dir, "again"), 'name = "Again"\n');
  assert.ok((await h.until((g) => g.includes("again"))).includes("again"));
});

test("what a card keeps, written after its Board: heard as news of that Board, whoever writes it", async (t) => {
  const { tmp, dir, boards } = setup(t);
  const none = outOfWatches(tmp);
  if (none) return t.skip(none);
  boards.put("compare", { name: "Compare", cards: [] });
  boards.put("kept", { name: "Kept", cards: [] });
  boards.flush();
  boards.keepPinned("kept", "c1", pin(1)); // its folder is there before the watch is
  const h = heard(boards, tmp);
  t.after(() => h.close());
  // a second server on the folder, as a shared hub's beside the desktop's
  const other = new Boards(dir, APP);
  t.after(() => other.close());
  const news = async (file: string, write: () => void, gone: string[] = []) => {
    await new Promise((r) => setTimeout(r, 200)); // what was told of before has come
    h.got.length = 0;
    write();
    assert.deepEqual([...new Set(await h.until((g) => g.includes(file)))].sort(), [...gone, file].sort());
  };
  await news("compare", () => other.keepPinned("compare", "c1", pin(1))); // the first: its folder is made
  await news("compare", () => other.keepPinned("compare", "c2", pin(2)));
  await news("kept", () => other.keepPinned("kept", "c2", pin(2)));
  // renamed: what is written in the folder under its new name is heard under it
  await news("later", () => other.rename("kept", "Later"), ["kept"]);
  await news("later", () => other.keepPinned("later", "c3", pin(3)));
  // removed and made again
  other.remove("compare");
  await news("compare", () => other.put("compare", { name: "Compare", cards: [] }, null, true));
  await news("compare", () => other.keepPinned("compare", "c1", pin(1)));
});

test("a folder that has Boards already: the watch starts on it", async (t) => {
  const { tmp, dir, boards } = setup(t);
  const none = outOfWatches(tmp);
  if (none) return t.skip(none);
  fs.mkdirSync(dir, { recursive: true });
  const h = heard(boards, tmp);
  t.after(() => h.close());
  fs.writeFileSync(file(dir, "x"), 'name = "X"\n');
  assert.ok((await h.until((g) => g.includes("x"))).includes("x"));
});

test("a pinned card's copy as the page sends it: kept, read back, forgotten; what isn't one refused", (t) => {
  const { dir, boards } = setup(t);
  const theta = { kind: "variable", time: "2026-12-14T14:02:11Z", value: 3 } as const;
  assert.deepEqual(boards.putPin("b", "c1", { ...theta, glow: true }), theta, "as the app reads it");
  assert.deepEqual(boards.pinOf("b", "c1"), theta);
  assert.deepEqual(fs.readdirSync(path.join(dir, "b")), ["c1.json"]);
  refuses(() => boards.putPin("b", "c1", { ...theta, time: undefined }), 400, /pinned card's copy: .*time is missing/);
  refuses(() => boards.putPin("b", "c1", { kind: "figure", time: "t" }), 400, /keeps its picture/);
  refuses(() => boards.putPin("../b", "c1", theta), 400);
  assert.deepEqual(boards.pinOf("b", "c1"), theta, "a refused copy leaves the kept one");
  boards.keepPinned("b", "c1", undefined);
  refuses(() => boards.pinOf("b", "c1"), 404, /No pinned copy for c1/);
  // a file that isn't a copy: reported, left as it is
  fs.writeFileSync(path.join(dir, "b", "c9.json"), "{ not json");
  refuses(() => boards.pinOf("b", "c9"), 409);
  assert.equal(fs.readFileSync(path.join(dir, "b", "c9.json"), "utf8"), "{ not json");
});

test("two pages: a change names the revision it was made on; one made on an older one is refused with the Board now", (t) => {
  const { boards } = setup(t);
  const made = boards.put("b", { name: "B", cards: [{ id: "w", kind: "variable", name: "ω" }] }, null);
  assert.equal(made.rev, boards.revOf(made.board));
  // a new Board named again as new: it is there now
  assert.throws(
    () => boards.put("b", { name: "B", cards: [] }, null),
    (e: unknown) => e instanceof BoardChanged && e.status === 409 && e.board?.cards[0]?.id === "w",
  );
  // page A's change on the revision it read is taken; page B's, on the same one, is refused with A's Board
  const a = boards.put("b", { name: "B", cards: [] }, made.rev);
  assert.throws(
    () => boards.put("b", { name: "B renamed", cards: [{ id: "w", kind: "variable", name: "ω" }] }, made.rev),
    (e: unknown) =>
      e instanceof BoardChanged && e.reason === "changed" && e.rev === a.rev && e.board?.cards.length === 0,
  );
  // made again on A's, it is taken
  assert.equal(boards.put("b", { name: "B renamed", cards: [] }, a.rev).board.name, "B renamed");
  // without a revision a Board is taken whatever it is now (as before)
  assert.equal(boards.put("b", { name: "C", cards: [] }).board.name, "C");
  // a Board gone meanwhile: a change on a revision of it is refused, with none
  boards.flush();
  const rev = boards.read("b").rev;
  boards.remove("b");
  assert.throws(
    () => boards.put("b", { name: "C", cards: [] }, rev),
    (e: unknown) => e instanceof BoardChanged && e.board === null,
  );
  // a hand edit changes the revision
  boards.put("h", { name: "H", cards: [] });
  boards.flush();
  const before = boards.read("h").rev;
  fs.writeFileSync(path.join(boards.dir, "h.toml"), 'name = "H"\ncolumns = 3\n');
  assert.notEqual(boards.read("h").rev, before);
  assert.throws(() => boards.put("h", { name: "H", cards: [] }, before), BoardChanged);
});

test("a Board removed stays removed: a change made on it, or as made on no Board, is refused unless the page makes a new one", (t) => {
  const { boards } = setup(t);
  const made = boards.put("b", { name: "B", cards: [{ id: "w", kind: "variable", name: "ω" }] }, null);
  boards.flush();
  boards.remove("b");
  const gone = (e: unknown) => e instanceof BoardChanged && e.status === 409 && e.board === null;
  // a page that missed the removal: its change on the Board it read, and that change sent again as a new Board
  assert.throws(() => boards.put("b", { name: "B", cards: [] }, made.rev), gone);
  assert.throws(() => boards.put("b", { name: "B", cards: [] }, null), gone);
  boards.flush();
  assert.equal(fs.existsSync(path.join(boards.dir, "b.toml")), false, "nothing written: the removal holds");
  // a Board made here as a new one (New board, Undo of the removal) is kept, and a change on it after
  const back = boards.put("b", { name: "B", cards: [] }, null, true);
  assert.equal(boards.put("b", { name: "B2", cards: [] }, back.rev).board.name, "B2");
  // a Board never there: made on no Board, it is new
  assert.equal(boards.put("n", { name: "N", cards: [] }, null).board.name, "N");
  // renamed away: the old file is gone as a removed one is, the new one takes changes
  boards.flush();
  const r = boards.rename("n", "Other");
  assert.equal(r.file, "other");
  assert.throws(() => boards.put("n", { name: "N", cards: [] }, null), gone);
  assert.equal(boards.put("other", { name: "Other", cards: [] }, r.rev).board.name, "Other");
});

test("a write that fails is said, kept as the Board the server holds, tried again, and said again once written", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kit-boards-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, ".sketch", "boards");
  const boards = new Boards(dir, { ...APP, gather: 10, retry: 40 });
  t.after(() => boards.close());
  const told: [string, string, string | null][] = [];
  boards.onWrite = (file, name, error) => told.push([file, name, error]);
  // the file can't be written: where its temporary file goes is a folder
  t.mock.method(crypto, "randomBytes", (n: number) => Buffer.alloc(n));
  const blocker = path.join(dir, temporary("b.toml"));
  fs.mkdirSync(blocker, { recursive: true });
  boards.put("b", { name: "B", columns: 2, cards: [] });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(fs.existsSync(path.join(dir, "b.toml")), false);
  assert.equal(told.length, 1, "said once");
  assert.deepEqual(told[0].slice(0, 2), ["b", "B"]);
  assert.match(told[0][2] ?? "", /couldn't be saved: file already exists/);
  const listed = boards.list();
  assert.deepEqual(
    listed.boards.map((b) => [b.file, b.board.columns]),
    [["b", 2]],
    "listed as the server holds it",
  );
  assert.equal(listed.failing?.[0]?.file, "b");
  // a change meanwhile is kept too, and the one written
  boards.put("b", { name: "B", columns: 3, cards: [] }, boards.revOf(listed.boards[0].board));
  assert.equal(told.length, 1, "the same failure isn't said again");
  fs.rmSync(blocker, { recursive: true });
  for (let i = 0; i < 100 && !fs.existsSync(path.join(dir, "b.toml")); i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(fs.readFileSync(path.join(dir, "b.toml"), "utf8"), 'name = "B"\ncolumns = 3\n', "tried again: written");
  assert.deepEqual(told.at(-1), ["b", "B", null], "said once written");
  assert.equal(boards.list().failing, undefined);
});

test("in a shared hub: the place in the hub is said, not the computer's; a link that leads out reads as no Board", (t) => {
  const { tmp } = setup(t);
  const hub = path.join(tmp, "hub"),
    dir = path.join(hub, ".sketch", "boards");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(tmp, "secret.toml"), 'name = "Secret"\n');
  fs.symlinkSync(path.join(tmp, "secret.toml"), file(dir, "out"));
  fs.writeFileSync(file(hub, "kept"), 'name = "Kept"\n');
  fs.symlinkSync(file(hub, "kept"), file(dir, "in"));
  const own = new Boards(dir, { ...APP, within: hub });
  const shared = new Boards(dir, {
    ...APP,
    within: hub,
    closed: ".sketch/boards",
    tells: (why) => why.replaceAll(hub, "the hub"),
  });
  t.after(() => shared.close());
  t.after(() => own.close());
  const listed = shared.list();
  assert.equal(listed.dir, ".sketch/boards");
  assert.deepEqual(
    listed.boards.map((b) => b.file),
    ["in"],
    "a link inside the hub is a Board",
  );
  refuses(() => shared.read("out"), 404);
  // what a pinned card keeps: its folder, or its file, a link that leads out
  const kept = JSON.stringify(pin(1));
  fs.mkdirSync(path.join(tmp, "pins"));
  fs.writeFileSync(path.join(tmp, "pins", "c1.json"), kept);
  fs.symlinkSync(path.join(tmp, "pins"), path.join(dir, "in"));
  fs.mkdirSync(path.join(dir, "kept"));
  fs.writeFileSync(path.join(dir, "kept", "c1.json"), kept);
  fs.symlinkSync(path.join(tmp, "pins", "c1.json"), path.join(dir, "kept", "c2.json"));
  assert.deepEqual(shared.pinOf("kept", "c1"), pin(1));
  for (const [board, card] of [
    ["in", "c1"],
    ["kept", "c2"],
  ]) {
    refuses(() => shared.pinOf(board, card), 404);
    assert.equal(shared.pinned(board, card), undefined);
  }
  // a write never leaves the folder, shared or not: it fails, is said and kept, and the file outside is as it was
  const told: (string | null)[] = [];
  shared.onWrite = (_file, _name, error) => told.push(error);
  shared.put("in", { name: "Kept", columns: 3, cards: [] });
  shared.flush();
  assert.equal(fs.readFileSync(file(hub, "kept"), "utf8"), 'name = "Kept"\ncolumns = 3\n', "a link stays a link");
  own.put("out", { name: "Mine", cards: [] });
  own.flush();
  assert.equal(fs.readFileSync(path.join(tmp, "secret.toml"), "utf8"), 'name = "Secret"\n');
  assert.equal(own.list().failing?.[0]?.file, "out");
  t.mock.method(crypto, "randomBytes", (n: number) => Buffer.alloc(n));
  fs.mkdirSync(path.join(dir, temporary("new.toml")));
  shared.put("new", { name: "New", cards: [] });
  shared.flush();
  assert.equal(told.length, 1);
  assert.doesNotMatch(told[0] ?? "", new RegExp(tmp), "without where the hub is");
});

test("plain JavaScript under its own subpaths, so an app's server (run without a bundle) loads it", async () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  for (const [name, at] of [
    ["./boards-server", "./src/boards-server"],
    ["./board/file", "./src/board/boardFile"],
  ])
    assert.deepEqual(pkg.exports[name], { types: `${at}.d.ts`, default: `${at}.js` });
  // all it needs is what the kit ships as plain JavaScript
  for (const f of ["src/boards-server.js", "src/board/boardFile.js"])
    for (const [, from] of fs.readFileSync(f, "utf8").matchAll(/^import .* from "([^"]+)";$/gm))
      assert.match(from, /^node:|\.js$/, `${f}: ${from}`);
});
