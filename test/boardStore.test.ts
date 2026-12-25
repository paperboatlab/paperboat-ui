// The Boards on a server that only keeps texts (`textBoards`, boardStore.ts), and what the page holds of the pinned
// cards' copies (boardPins.ts), on the server in memory of demo/boardServer.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { boardServer } from "../demo/boardServer.ts";
import { boardPins } from "../src/board/boardPins.ts";
import { type BoardRefusal, textBoards } from "../src/board/boardStore.ts";
import { type RunCard, runFiles } from "./boardApps.ts";

type Pin = { runs: number[] };
const readPin = (v: unknown) => v as Pin;
const run = (id: string, more: Partial<RunCard> = {}): RunCard => ({
  id,
  model: "Drive",
  runs: ["1"],
  size: "M",
  ...more,
});
const board = (name: string, ...cards: RunCard[]) => ({ name, columns: 6, cards });
const TWO = runFiles.writeBoard(board("Compare", run("c1"), run("c2")));
const open = (first: Record<string, string> = { compare: TWO }) => {
  const s = boardServer(first);
  return { ...s, store: textBoards(s.server, runFiles, readPin) };
};
const refused = async (p: Promise<unknown>): Promise<BoardRefusal<RunCard>> => {
  try {
    await p;
  } catch (e) {
    return e as BoardRefusal<RunCard>;
  }
  return assert.fail("it was not refused");
};

test("the list: every Board read, by its file's name; a text that is none said and left as it is", async () => {
  const bad = 'name = "B"\ncolumns = [6\n';
  const { store, files } = open({ "board-10": TWO, "board-2": TWO, bad, half: 'name = "Half"\n[[card]]\nid = "c1"\n' });
  const { boards, bad: none, dir } = await store.list();
  assert.deepEqual(
    boards.map((b) => [b.file, b.board.name, b.board.cards.length, typeof b.rev]),
    [
      ["board-2", "Compare", 2, "string"],
      ["board-10", "Compare", 2, "string"],
    ],
  );
  assert.deepEqual(
    none.map((b) => b.file),
    ["bad", "half"],
  );
  assert.match(none[0].error, /^line \d+: /);
  assert.equal(none[1].error, "card 1: model is missing");
  assert.equal(dir, "/home/me/lab/boards");
  assert.equal(files().bad, bad);
});

test("a change is kept as the Board's text; one on an older revision is refused with the Board as it is now", async () => {
  const { store, files } = open();
  const [first] = (await store.list()).boards;
  const kept = await store.put("compare", board("Compare", run("c1")), first.rev as string, false);
  assert.equal(files().compare, runFiles.writeBoard(board("Compare", run("c1"))));
  assert.notEqual(kept.rev, first.rev);
  const no = await refused(store.put("compare", board("Compare"), first.rev as string, false));
  assert.equal(no.status, 409);
  assert.deepEqual(no.conflict, { board: board("Compare", run("c1")), rev: kept.rev });
  // what is no Board never leaves the page
  const wrong = { ...board("Compare"), columns: 0 };
  assert.match((await refused(store.put("compare", wrong, kept.rev as string, false))).message, /columns/);
});

test("a Board that was removed stays gone, unless the page makes a new one there", async () => {
  const { store, files } = open();
  const [{ rev }] = (await store.list()).boards;
  await store.remove("compare");
  const no = await refused(store.put("compare", board("Compare"), rev as string, false));
  assert.deepEqual(no.conflict, { board: null, rev: null });
  assert.deepEqual((await refused(store.put("compare", board("Compare"), null, false))).conflict?.board, null);
  await store.put("compare", board("Compare"), null, true);
  assert.deepEqual(Object.keys(files()), ["compare"]);
});

test("a change on a file that someone made no Board is refused, and the file left", async () => {
  const { store, edit, files } = open();
  const [{ rev }] = (await store.list()).boards;
  edit("compare", "not = [a board");
  const no = await refused(store.put("compare", board("Compare"), rev as string, false));
  assert.equal(no.status, 409);
  assert.equal(no.conflict, undefined, "nothing to make the change again on");
  assert.equal(files().compare, "not = [a board");
});

test("a rename: the name in the text, the file it makes, what its cards keep with it; on a newer text too", async () => {
  const { store, server, files, pins, edit } = open({ compare: TWO, "a-b": TWO });
  await store.keepPin("compare", "c1", { runs: [1] });
  const to = await store.rename("compare", "A b");
  assert.equal(to.file, "a-b-2", "another Board has that name's file");
  assert.equal(to.board.name, "A b");
  assert.deepEqual([...pins], [["a-b-2/c1", { runs: [1] }]]);
  // another page changes the Board while the rename is on its way: both hold
  const text = server.rename;
  let once = true;
  server.rename = (...asked) => {
    if (once) edit("a-b-2", runFiles.writeBoard(board("A b", run("c9"))));
    once = false;
    return text(...asked);
  };
  const again = await store.rename("a-b-2", "Later");
  assert.deepEqual([again.file, again.board.cards.map((c) => c.id)], ["later", ["c9"]]);
  assert.deepEqual(Object.keys(files()).sort(), ["a-b", "later"]);
  assert.equal((await refused(store.rename("nope", "X"))).status, 404);
});

test("a copy is read once, kept with its card's run, and given back by an Undo after it went", async () => {
  const { store, server, pins: there } = open();
  const failed: unknown[] = [];
  let asked = 0;
  const read = server.pin;
  const counted = textBoards({ ...server, pin: (...a) => (asked++, read(...a)) }, runFiles, readPin);
  const pins = boardPins<Pin>(counted, (e) => failed.push(e));
  const c = run("c1", { pinned: "1" });
  assert.equal(pins.of("compare", run("c1")), undefined, "a card without a pin has none");
  await store.keepPin("compare", "c1", { runs: [1] });
  assert.equal(pins.of("compare", c), undefined, "not read yet");
  assert.deepEqual(await Promise.all([pins.load("compare", c), pins.load("compare", c)]), [
    { runs: [1] },
    { runs: [1] },
  ]);
  assert.equal(asked, 1);
  assert.deepEqual(pins.of("compare", c), { runs: [1] });
  pins.forget("compare", "c1");
  await new Promise((r) => setTimeout(r));
  assert.equal(there.size, 0);
  assert.deepEqual(pins.of("compare", c), { runs: [1] }, "the page has it still");
  // pinned again to another run: another copy
  assert.equal(await pins.load("compare", { id: "c1", pinned: "2" }), null, "there is none");
  assert.deepEqual(failed, []);
});

test("a copy that is being made is neither read nor said to be gone; kept or not made, it is told", async () => {
  const { store, calls } = open();
  const pins = boardPins<Pin>(store, () => {});
  let told = 0;
  const stop = pins.watch(() => told++);
  const c = { id: "c1", pinned: "3" };
  let made = () => {};
  pins.making("compare", "c1", "3", new Promise<void>((r) => (made = r)));
  const wait = pins.load("compare", c);
  assert.equal(pins.of("compare", c), undefined);
  pins.keep("compare", "c1", "3", { runs: [3] });
  made();
  assert.deepEqual(await wait, { runs: [3] });
  assert.deepEqual([told, calls], [1, ["keep compare/c1"]]);
  // the app had nothing to keep: what the server has
  pins.making("compare", "c2", "3", Promise.resolve());
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(pins.of("compare", { id: "c2", pinned: "3" }), null);
  stop();
  pins.keep("compare", "c2", "3", { runs: [3] });
  assert.equal(told, 2);
});
