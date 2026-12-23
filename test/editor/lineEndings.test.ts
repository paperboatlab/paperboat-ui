// A file keeps its line endings (paperboat-ui#488): the editor's document ends every line with "\n", so what the file
// had is kept beside it, through changes, undo and redo.
import assert from "node:assert/strict";
import { test } from "node:test";
import { history, insertNewline, isolateHistory, redo, undo } from "@codemirror/commands";
import { type ChangeSpec, EditorState, type Transaction } from "@codemirror/state";
import { endingsFrom, fileText, lineEndings } from "../../src/editor/lineEndings.ts";

function editor(text: string) {
  let state = EditorState.create({ doc: text, extensions: [history(), lineEndings(text)] });
  const dispatch = (tr: Transaction) => {
    state = tr.state;
  };
  return {
    change: (changes: ChangeSpec) =>
      dispatch(state.update({ changes, userEvent: "input", annotations: isolateHistory.of("full") })),
    /** Enter at `at`, as the key does it. */
    enter: (at: number) => {
      dispatch(state.update({ selection: { anchor: at } }));
      insertNewline({ state, dispatch });
    },
    undo: () => undo({ state, dispatch }),
    redo: () => redo({ state, dispatch }),
    get state() {
      return state;
    },
    get file() {
      return fileText(state);
    },
  };
}

test("an untouched file is written as it was read", () => {
  for (const text of ["", "a", "a\nb\n", "a\r\nb\r\n", "a\r\nb\nc\r\nd", "a\rb\r", "\r\n\r\n\n", "\ufeffa\r\nb"])
    assert.equal(editor(text).file, text, JSON.stringify(text));
});

test("one changed line keeps the file's endings, and a new line takes them", () => {
  const e = editor("one\r\ntwo\r\nthree\r\n");
  e.change({ from: 4, to: 7, insert: "TWO" });
  assert.equal(e.file, "one\r\nTWO\r\nthree\r\n");
  e.change({ from: 7, insert: "\nbetween" }); // Enter at the end of a line
  assert.equal(e.file, "one\r\nTWO\r\nbetween\r\nthree\r\n");
  e.change({ from: 0, insert: "x\r\ny\nz\n" }); // pasted with endings of its own: they are the file's now
  assert.equal(e.file, "x\r\ny\r\nz\r\none\r\nTWO\r\nbetween\r\nthree\r\n");
});

// a, c and e's "e\n" differ from the file's usual CR LF
const MIXED = "a\nb\r\nc\r\nd\r\ne\n";

test("in a file with both, a line nobody touched keeps its own, and a new one takes the commoner", () => {
  const e = editor(MIXED);
  e.change({ from: 2, to: 3, insert: "B" });
  assert.equal(e.file, "a\nB\r\nc\r\nd\r\ne\n");
  e.change({ from: 0, insert: "top\n" });
  assert.equal(e.file, "top\r\na\nB\r\nc\r\nd\r\ne\n");
});

test("Enter at the end of a line leaves that line's ending to it", () => {
  const e = editor(MIXED);
  e.enter(1); // after "a"
  assert.equal(e.file, "a\n\r\nb\r\nc\r\nd\r\ne\n");
  e.change({ from: 2, insert: "new" });
  assert.equal(e.file, "a\nnew\r\nb\r\nc\r\nd\r\ne\n");
  e.undo();
  e.undo();
  assert.equal(e.file, MIXED);
  e.redo();
  assert.equal(e.file, "a\n\r\nb\r\nc\r\nd\r\ne\n");
});

test("taking away the lines after a line leaves its ending to it", () => {
  const text = "a\n\r\nb\r\nc\r\n";
  const e = editor(text);
  e.change({ from: 1, to: 2 }); // Backspace on the empty line
  assert.equal(e.file, "a\nb\r\nc\r\n");
  e.undo();
  assert.equal(e.file, text);
  e.change({ from: 1, to: 4 }); // from the end of "a" to the end of "b"
  assert.equal(e.file, "a\nc\r\n");
  e.undo();
  assert.equal(e.file, text);
});

test("Ctrl Z brings a line back with its own ending, and redo takes it again", () => {
  const e = editor("a\r\nb\nc\r\nd\r\n");
  e.change({ from: 2, to: 4 }); // the line "b" and its odd break
  assert.equal(e.file, "a\r\nc\r\nd\r\n");
  e.undo();
  assert.equal(e.file, "a\r\nb\nc\r\nd\r\n");
  e.redo();
  assert.equal(e.file, "a\r\nc\r\nd\r\n");
  e.undo();
  assert.equal(e.file, "a\r\nb\nc\r\nd\r\n");
});

test("endings taken with a text from elsewhere are undone with it", () => {
  const e = editor("a\r\nb\r\n");
  e.change({ from: 0, insert: "x" });
  let state = e.state;
  state = state.update({
    changes: { from: 1, to: 2, insert: "A" },
    effects: endingsFrom("xA\nb\n"),
    annotations: isolateHistory.of("full"),
  }).state;
  assert.equal(fileText(state), "xA\nb\n");
  undo({
    state,
    dispatch: (tr) => {
      state = tr.state;
    },
  });
  assert.equal(fileText(state), "xa\r\nb\r\n");
});
