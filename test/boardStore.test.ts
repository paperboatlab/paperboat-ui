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
const readFail = (): Pin => {
  throw new Error("runs is missing");
};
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

/** Time for a call to the server in memory and its news. */
const moment = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test("a copy the server couldn't give is asked for again; one it has none of, once it tells of a change", async () => {
  const { server, set, pins: there } = open();
  let asked = 0;
  const read = server.pin;
  const counted = textBoards({ ...server, pin: (...a) => (asked++, read(...a)) }, runFiles, readPin);
  const pins = boardPins<Pin>(counted, () => {});
  const c = { id: "c1", pinned: "1" };
  there.set("compare/c1", { runs: [1] });
  set({ down: true });
  await assert.rejects(pins.load("compare", c), /out of reach/);
  assert.equal(pins.of("compare", c), undefined, "not said to be gone");
  set({ down: false });
  assert.deepEqual(await pins.load("compare", c), { runs: [1] });

  // none there: asked once, however often it is looked at
  const other = { id: "c2", pinned: "1" };
  asked = 0;
  assert.equal(await pins.load("compare", other), null);
  assert.equal(await pins.load("compare", other), null);
  assert.equal(asked, 1);
  let told = 0;
  pins.watch(() => told++);
  there.set("compare/c2", { runs: [2] });
  pins.again(); // the server told of a change
  assert.deepEqual([told, pins.of("compare", other)], [1, null], "said to be gone until the answer is here");
  assert.deepEqual(await pins.load("compare", other), { runs: [2] });
  assert.deepEqual(pins.of("compare", other), { runs: [2] });
  // a copy that is here isn't asked for again
  asked = 0;
  pins.again();
  await pins.load("compare", other);
  assert.equal(asked, 0);
});

test("told of a change while a copy is read: the answer that there is none doesn't stand", async () => {
  const { server, pins: there } = open();
  let answer = () => {};
  const read = server.pin;
  let first = true;
  // the first request is refused when the test says, as it was answered before the copy was written
  const late = textBoards(
    {
      ...server,
      pin: (...a) => {
        if (!first) return read(...a);
        first = false;
        return new Promise((_ok, no) => (answer = () => no(Object.assign(new Error("none"), { status: 404 }))));
      },
    },
    runFiles,
    readPin,
  );
  const pins = boardPins<Pin>(late, () => {});
  const c = { id: "c1", pinned: "1" };
  const one = pins.load("compare", c);
  there.set("compare/c1", { runs: [1] });
  pins.again();
  answer();
  assert.equal(await one, null);
  assert.deepEqual(await pins.load("compare", c), { runs: [1] });
});

test("what is no copy, or may not be read, is said to be gone and not asked for by itself", async () => {
  const { store, pins: there } = open();
  const none = textBoards({ ...boardServer().server, pin: async () => "nonsense" }, runFiles, readFail);
  const pins = boardPins<Pin>(none, () => {});
  assert.equal(await pins.load("compare", { id: "c1", pinned: "1" }), null);
  // on another folder than the page's (`away`): not "there is none"
  there.set("compare/c1", { runs: [1] });
  const moved = boardPins<Pin>(
    { ...store, pin: () => Promise.reject(Object.assign(new Error("another hub"), { status: 409 })), away: () => true },
    () => {},
  );
  await assert.rejects(moved.load("compare", { id: "c1", pinned: "1" }), /another hub/);
  assert.equal(moved.of("compare", { id: "c1", pinned: "1" }), undefined);
});

test("a copy the server didn't take is sent again; one it refuses is said and given up", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { store, set, pins: there } = open();
  const failed: string[] = [];
  const gaveUp: string[] = [];
  const pins = boardPins<Pin>(
    store,
    (e) => failed.push((e as Error).message),
    undefined,
    (e) => e && gaveUp.push((e as Error).message),
  );
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  set({ down: true });
  const kept = pins.keep("compare", "c1", "1", { runs: [1] });
  assert.deepEqual(pins.of("compare", { id: "c1", pinned: "1" }), { runs: [1] }, "on the page at once");
  await settle();
  for (const wait of [1000, 2000, 4000]) {
    t.mock.timers.tick(wait);
    await settle();
  }
  assert.deepEqual([there.size, failed], [0, ["The server is out of reach"]], "said once");
  assert.deepEqual(pins.pending(), [{ file: "compare", why: "The server is out of reach" }], "it waits");
  set({ down: false });
  t.mock.timers.tick(8000);
  assert.equal(await kept, true);
  assert.deepEqual([pins.pending(), gaveUp], [[], []]);
  assert.deepEqual(there.get("compare/c1"), { runs: [1] });
  // refused: a person who may only look
  set({ closed: true });
  assert.equal(await pins.keep("compare", "c2", "1", { runs: [2] }), false);
  assert.equal(failed.at(-1), "You may only look at this hub");
  assert.deepEqual([pins.pending(), gaveUp], [[], ["You may only look at this hub"]]);
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(there.has("compare/c2"), false);
});

test("a copy waiting to be sent goes where its Board went, and not at all once its card or Board has none", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { store, set, pins: there } = open();
  const renamed = new Map<string, string>();
  const pins = boardPins<Pin>(
    store,
    () => {},
    (file) => renamed.get(file) ?? file,
  );
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  set({ down: true });
  const moves = pins.keep("compare", "c1", "1", { runs: [1] });
  const unpinned = pins.keep("compare", "c2", "1", { runs: [2] });
  const removed = pins.keep("other", "c1", "1", { runs: [3] });
  // pinned again before the first copy went: only the newest is sent
  const old = pins.keep("compare", "c3", "1", { runs: [4] });
  const newest = pins.keep("compare", "c3", "2", { runs: [5] });
  await settle();
  renamed.set("compare", "later");
  // the card as the Board under its new name asks: the page has it, the server not yet
  assert.deepEqual(await pins.load("later", { id: "c1", pinned: "1" }), { runs: [1] });
  pins.forget("later", "c2");
  pins.drop("other");
  set({ down: false });
  t.mock.timers.tick(1000);
  assert.deepEqual(await Promise.all([moves, unpinned, removed, old, newest]), [true, false, false, false, true]);
  await settle();
  assert.deepEqual([...there].sort(), [
    ["later/c1", { runs: [1] }],
    ["later/c3", { runs: [5] }],
  ]);
});

test("two windows: the second shows a copy once the first one's is written", async () => {
  const { store, server, set } = open();
  const second = textBoards(server, runFiles, readPin);
  const there = boardPins<Pin>(second, () => {});
  const c = { id: "c1", pinned: "1" };
  // the second window reads the Board before the copy is written
  second.listen({ changed: there.again, write: () => {} });
  assert.equal(await there.load("compare", c), null);
  const here = boardPins<Pin>(store, () => {});
  set({ slow: 30 }); // a slow request
  await here.keep("compare", "c1", "1", { runs: [1] });
  await moment();
  assert.deepEqual(await there.load("compare", c), { runs: [1] });
});
