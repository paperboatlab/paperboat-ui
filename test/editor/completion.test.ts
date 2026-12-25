import assert from "node:assert/strict";
import { test } from "node:test";
import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState, Text } from "@codemirror/state";
import { completionOf } from "../../src/editor/completion.ts";
import {
  COMPLETE_LINES,
  completionText,
  fromBytes,
  type Language,
  runtimeComplete,
  runtimeLint,
  toBytes,
} from "../../src/editor/language.ts";
import { julia, python } from "../../src/editor/lang/index.ts";

const doc = (s: string) => Text.of(s.split("\n"));

test("a completion sends the statement the cursor is in, up to the cursor", () => {
  const src = [
    "using LinearAlgebra",
    "",
    "function f(x)",
    "    y = x + 1",
    "",
    "    # a note",
    "    pri",
    "end",
    "z = 1",
  ].join("\n");
  const at = src.indexOf("pri") + 3;
  assert.deepEqual(completionText(doc(src), at), {
    from: src.indexOf("function"),
    code: src.slice(src.indexOf("function"), at),
  });
  // at the margin: the line alone
  const z = src.length;
  assert.deepEqual(completionText(doc(src), z), { from: src.indexOf("z = 1"), code: "z = 1" });
  // after `end`, `else` and a closing bracket the statement goes on
  const py = ["if a:", "    b = 1", "else:", "    b = 2", "xs = [", "  1,", "]", "    xs.ap"].join("\n");
  assert.equal(completionText(doc(py), py.length).code, py.slice(py.indexOf("xs = [")));
  const jl = ["if a", "  1", "else", "  2", "end", "  ma"].join("\n");
  assert.equal(completionText(doc(jl), jl.length).code, jl);
  // the first line of the file, and at most COMPLETE_LINES back
  assert.equal(completionText(doc("  ab"), 4).from, 0);
  const deep = ["begin", ...Array.from({ length: 1000 }, (_, i) => `    v${i} = ${i}`)].join("\n");
  const { code } = completionText(doc(deep), deep.length);
  assert.equal(code.split("\n").length, COMPLETE_LINES + 1);
});

// the runtime as a test double: what it was asked, and REPLCompletions' answer (byte offsets into what it got)
function runtime() {
  const asked: { code: string; pos: number }[] = [];
  const session = {
    request: async (op: string, args: Record<string, unknown>) => {
      assert.equal(op, "complete");
      const code = args.code as string,
        pos = args.pos as number;
      asked.push({ code, pos });
      const word = /[\p{L}\p{N}_]+$/u.exec(fromBytesText(code, pos))![0];
      return { matches: ["println"], start: pos - new TextEncoder().encode(word).length, end: pos };
    },
  };
  return { asked, session };
}
const fromBytesText = (code: string, pos: number) => code.slice(0, fromBytes(code, pos));

test("in a 4,000-line file a key sends a line, not the file, and the answer lands where it was typed", async () => {
  const lines = Array.from({ length: 4000 }, (_, i) =>
    i % 10 === 0 ? `function f${i}(α)` : i % 10 === 9 ? "end" : `    y${i} = α + ${i}`,
  );
  lines.splice(2000, 0, "ψ = 1; pri");
  const src = lines.join("\n"),
    at = src.indexOf("pri") + 3;
  for (const lang of [julia, python]) {
    const { asked, session } = runtime();
    const source = completionOf(lang, session)!;
    const state = EditorState.create({ doc: src, selection: { anchor: at } });
    const r = (await source(new CompletionContext(state, at, false))) as CompletionResult;
    assert.equal(asked.length, 1);
    assert.equal(asked[0].code, "ψ = 1; pri");
    assert.equal(asked[0].pos, toBytes(asked[0].code, asked[0].code.length));
    assert.ok(new TextEncoder().encode(asked[0].code).length < 20, "a few bytes, not 100 KB");
    assert.equal(state.sliceDoc(r.from, r.to), "pri");
    assert.deepEqual(
      r.options.map((o) => o.label),
      ["println"],
    );
  }
});

test("the list shows each match's kind and line, when the runtime says them", async () => {
  const session = {
    request: async () => ({
      matches: ["Base", "sin", "x"],
      kinds: ["module", "function", ""],
      details: ["The standard library's core.", "Compute sine of x, where x is in radians.", ""],
      start: 0,
      end: 1,
    }),
  };
  const state = EditorState.create({ doc: "s", selection: { anchor: 1 } });
  const r = (await completionOf(julia, session)!(new CompletionContext(state, 1, true))) as CompletionResult;
  assert.deepEqual(
    r.options.map((o) => [o.label, o.type, o.detail]),
    [
      ["Base", "namespace", "The standard library's core."],
      ["sin", "function", "Compute sine of x, where x is in radians."],
      ["x", undefined, undefined],
    ],
  );
});

test("without a session nothing is asked", async () => {
  assert.equal(await runtimeComplete("pri", 3), null);
  const state = EditorState.create({ doc: "pri", selection: { anchor: 3 } });
  assert.equal(await completionOf(julia)!(new CompletionContext(state, 3, false)), null);
});

// a runtime is a manifest's: the kit names none that an app may use (paperboat-ui#115)
test("an app's own language is linted and completed by a runtime the kit has never heard of", async () => {
  const octave: Language = {
    id: "octave",
    label: "Octave",
    extensions: ["m"],
    runtime: "octave",
    grammar: () => [],
    lint: runtimeLint,
    complete: runtimeComplete,
  };
  const asked: string[] = [];
  const sessions: Record<string, { request: (op: string) => Promise<unknown> }> = {
    octave: {
      request: async (op) => {
        asked.push(op);
        return op === "lint"
          ? { problems: [{ from: 0, to: 2, severity: "error", message: "undefined" }] }
          : { matches: ["linspace"], start: 0, end: 3 };
      },
    },
  };
  const session = sessions[octave.runtime!];
  assert.equal((await octave.lint!("xx", session))[0].message, "undefined");
  assert.equal((await octave.complete!("lin", 3, session))!.options[0].label, "linspace");
  assert.deepEqual(asked, ["lint", "complete"]);
});
