import assert from "node:assert/strict";
import { test } from "node:test";
import { CTRL, MOD, NO_CHROMIUM, openChromium, sleep, type Chromium } from "../browser.ts";
import { READ_ONLY_HINT } from "../../src/editor/readOnly.ts";

// A read-only editor in Chromium (readOnlyKeys.page.tsx): the keys that don't change the text work in Vim and Helix
// (motions, selections and visual mode, search, yank, scrolling), the ones that do are stopped with the hint
// (julix#234). Skipped where no Chromium is installed (CHROME names one).

const TEXT = Array.from({ length: 40 }, (_, i) => `line${i + 1} alpha beta gamma`).join("\n");

type Seen = { head: number; anchor: number; line: number; col: number; text: string; scroll: number };

/** The app showing a changed file: `reloadText` puts the new text in the editor, read-only or not. */
const reloaded = async (chrome: Chromium, id: string) => {
  const ok = await chrome.ev<boolean>(
    `window.reloadText(window.views["${id}"], "reloaded\\n" + window.views["${id}"].state.doc.toString())`,
  );
  assert.equal(ok, true, "reloadText reports a change");
  assert.match(
    await chrome.ev<string>(`window.views["${id}"].state.doc.toString()`),
    /^reloaded\n/,
    "the new text is in",
  );
};

function editor(c: Chromium, id: string) {
  // Helix's cursor is a one-character selection (its editor starts with it, anchor 1 and head 0)
  const caret = id.startsWith("helix") ? "{ anchor: 1, head: 0 }" : "{ anchor: 0 }";
  const at = (expr: string) => `(() => { const v = window.views["${id}"]; ${expr} })()`;
  const seen = () =>
    c.ev<Seen>(
      at(`const s = v.state.selection.main, l = v.state.doc.lineAt(s.head);
        return { head: s.head, anchor: s.anchor, line: l.number, col: s.head - l.from, text: v.state.doc.toString(),
          scroll: v.scrollDOM.scrollTop };`),
    );
  const selected = () => c.ev<string>(at("const s = v.state.selection.main; return v.state.sliceDoc(s.from, s.to);"));
  /** The first line of the keys' panel: what the user reads there. */
  const panel = () =>
    c.ev<string>(
      at(
        `const p = v.dom.querySelector(".cm-vim-panel, .cm-hx-status-panel"); return (p?.innerText ?? "").split("\\n")[0].trim();`,
      ),
    );
  /** The mode the keys are in. Vim is asked: its panel shows a message ("1 lines yanked") in the mode's place for some
   * seconds, and whether they have run out by a second look depends on how busy the machine is. */
  const mode = () =>
    id.startsWith("vim")
      ? c.ev<string>(
          at(`const vim = v.cm.state.vim; return vim.insertMode ? "insert" : vim.visualMode ? "visual" : "normal";`),
        )
      : panel();
  const hint = () =>
    c.ev<string | null>(
      `(() => { const h = document.querySelector("#${id} .pb-readonly-hint"); return h?.classList.contains("on") ? h.textContent : null; })()`,
    );
  const clearHint = () =>
    c.ev(`document.querySelectorAll("#${id} .pb-readonly-hint").forEach((h) => h.classList.remove("on"))`);
  /** Focus the editor and put the caret at the start. */
  const start = async () => {
    await c.ev(at(`v.focus(); v.dispatch({ selection: ${caret}, scrollIntoView: true }); v.scrollDOM.scrollTop = 0;`));
    await c.until(at("return document.activeElement === v.contentDOM;"));
    await sleep(100);
  };
  const type = async (keys: string | string[], modifiers = 0) => {
    for (const k of typeof keys === "string" ? [...keys] : keys) {
      await c.key(k, modifiers);
      await sleep(40);
    }
    await sleep(60);
  };
  return { seen, selected, panel, mode, hint, clearHint, start, type };
}

/** Each key sequence of the keys' modes that moves, selects or copies: what it must do in a read-only file. */
const MOVES: Record<"vim" | "helix", { name: string; keys: string[]; check: (s: Seen, before: Seen) => boolean }[]> = {
  vim: [
    { name: "l moves right", keys: ["l", "l"], check: (s) => s.line === 1 && s.col === 2 },
    { name: "w moves a word", keys: ["w"], check: (s) => s.line === 1 && s.col === 6 },
    { name: "j moves down", keys: ["j", "j"], check: (s) => s.line === 3 },
    { name: "k moves up", keys: ["j", "j", "k"], check: (s) => s.line === 2 },
    { name: "G goes to the last line", keys: ["G"], check: (s) => s.line === 40 },
    { name: "gg goes to the first", keys: ["G", "g", "g"], check: (s) => s.line === 1 },
    { name: "$ goes to the end of the line", keys: ["$"], check: (s) => s.col === 21 },
    { name: "f finds a letter", keys: ["f", "b"], check: (s) => s.col === 12 },
    { name: "e goes to a word's end", keys: ["e"], check: (s) => s.col === 4 },
    { name: "b goes back a word", keys: ["w", "w", "b"], check: (s) => s.col === 6 },
  ],
  helix: [
    { name: "l moves right", keys: ["l", "l"], check: (s) => s.line === 1 && s.head > 0 },
    { name: "j moves down", keys: ["j", "j"], check: (s) => s.line === 3 },
    { name: "k moves up", keys: ["j", "j", "k"], check: (s) => s.line === 2 },
    { name: "w selects the next word", keys: ["w"], check: (s) => s.head !== s.anchor },
    { name: "b goes back a word", keys: ["w", "w", "b"], check: (s) => s.line === 1 },
    { name: "G goes to a line", keys: ["g", "e"], check: (s) => s.line === 40 },
    { name: "gg goes to the first", keys: ["g", "e", "g", "g"], check: (s) => s.line === 1 },
    { name: "f finds a letter", keys: ["f", "b"], check: (s) => s.head !== s.anchor },
  ],
};

for (const keys of ["vim", "helix"] as const) {
  test(`${keys}: a read-only file moves, selects, searches, yanks and scrolls`, {
    skip: NO_CHROMIUM,
    timeout: 180_000,
  }, async () => {
    const chrome = await openChromium(`readonly-${keys}`, { width: 700, height: 1000 });
    try {
      await chrome.navigate(await chrome.bundle("test/editor/readOnlyKeys.page.tsx"));
      assert.ok(
        await chrome.until("Object.keys(window.views).length >= 5 && Object.values(window.views).every(Boolean)"),
      );
      const e = editor(chrome, `${keys}-ro`);

      // the motions
      for (const m of MOVES[keys]) {
        await e.start();
        const before = await e.seen();
        await e.type(m.keys);
        const s = await e.seen();
        assert.ok(m.check(s, before), `${m.name}: ${JSON.stringify(s)}`);
        assert.equal(s.text, TEXT, `${m.name}: the text is as it was`);
        assert.equal(await e.hint(), null, `${m.name}: no hint, it doesn't edit`);
      }

      // a selection: visual mode (Vim's v and V, Helix's v), the selection grows with a motion and is yanked
      await e.start();
      await e.type(["v", "e"]);
      assert.match(
        await e.selected(),
        /^line1/,
        `the selection grows with the motion: ${JSON.stringify(await e.seen()).slice(0, 60)} ${await e.panel()}`,
      );
      assert.notEqual(await e.panel(), "", "the mode shows");
      await e.type(["y"]); // yank: copies, changes nothing
      assert.equal((await e.seen()).text, TEXT);
      assert.equal(await e.hint(), null, "yank doesn't edit");
      await e.type(["Escape"]);
      await e.start();
      await e.type(keys === "vim" ? ["V", "j"] : ["x", "x"]);
      assert.equal((await e.selected()).split("\n").length >= 2, true, "a line selection takes two lines");
      await e.type(["Escape"]);

      // search: `/` types in the editor's own line, Enter goes to the match
      await e.start();
      await e.type(["/"]);
      await e.type("line7 ");
      await e.type(["Enter"]);
      await sleep(200);
      assert.equal((await e.seen()).line, 7, `search finds the line: ${JSON.stringify(await e.seen())}`);
      assert.equal((await e.seen()).text, TEXT);

      // scrolling: a page down moves the view (and the caret) down, a page up back
      await e.start();
      await e.type(["d"], CTRL);
      const down = await e.seen();
      assert.ok(down.line > 1 || down.scroll > 0, `Ctrl-d scrolls: ${JSON.stringify(down)}`);
      assert.equal(down.text, TEXT);
      await e.type(["u"], CTRL);
      const up = await e.seen();
      assert.ok(up.line < down.line || up.scroll < down.scroll, `Ctrl-u scrolls back: ${JSON.stringify(up)}`);
      assert.equal(await e.hint(), null, "scrolling doesn't edit");
    } finally {
      await chrome.close();
    }
  });

  test(`${keys}: a read-only file stops the keys that edit and says so`, {
    skip: NO_CHROMIUM,
    timeout: 180_000,
  }, async () => {
    const chrome = await openChromium(`readonly-edit-${keys}`, { width: 700, height: 1000 });
    try {
      await chrome.navigate(await chrome.bundle("test/editor/readOnlyKeys.page.tsx"));
      assert.ok(
        await chrome.until("Object.keys(window.views).length >= 5 && Object.values(window.views).every(Boolean)"),
      );
      const e = editor(chrome, `${keys}-ro`);
      const rw = editor(chrome, `${keys}-rw`);

      // the apps read the flag (Malachite hides its table bar by it): set in every mode, and not on an editor to edit
      assert.equal(await chrome.ev<boolean>(`window.views["${keys}-ro"].state.readOnly`), true, "state.readOnly");
      assert.equal(await chrome.ev<boolean>(`window.views["${keys}-rw"].state.readOnly`), false);

      // insert, delete, change, paste, undo and redo: each stopped, each with the hint, the text and the mode as they were
      const edits: [string, string[], number?][] =
        keys === "vim"
          ? [
              ["i", ["i"]],
              ["a", ["a"]],
              ["A", ["A"]],
              ["o", ["o"]],
              ["s", ["s"]],
              ["x", ["x"]],
              ["dd", ["d", "d"]],
              ["dw", ["d", "w"]],
              ["cw", ["c", "w"]],
              ["r", ["r", "z"]],
              ["R", ["R"]],
              ["J", ["J"]],
              ["~", ["~"]],
              ["p", ["p"]],
              ["P", ["P"]],
              ["u", ["u"]],
              ["Ctrl-r", ["r"], CTRL],
              [".", ["."]],
              [">>", [">", ">"]],
            ]
          : [
              ["i", ["i"]],
              ["a", ["a"]],
              ["I", ["I"]],
              ["o", ["o"]],
              ["c", ["c"]],
              ["d", ["d"]],
              ["p", ["p"]],
              ["u", ["u"]],
              ["U", ["U"]],
              ["r", ["r", "z"]],
              ["J", ["J"]],
              ["~", ["~"]],
              [">", [">"]],
            ];
      // something yanked, for the paste keys to put
      await e.start();
      await e.type(keys === "vim" ? ["y", "y"] : ["y"]);
      for (const [name, seq, mod] of edits) {
        await e.start();
        await e.clearHint();
        const modeBefore = await e.mode();
        await e.type(seq, mod ?? 0);
        await sleep(60);
        const s = await e.seen();
        assert.equal(s.text, TEXT, `${name}: the text is as it was`);
        assert.equal(await e.hint(), READ_ONLY_HINT, `${name}: the hint`);
        // a key that edits leaves the mode as it was (normal): Vim's insert and Helix's never start
        assert.equal(await e.mode(), modeBefore, `${name}: still in ${modeBefore}`);
        // and the keys still work after it
        await e.type(["j"]);
        assert.equal((await e.seen()).line, s.line + 1, `${name}: keys go on moving`);
        await e.type(["Escape"]);
      }

      // a letter typed after a refused `i` is not typed
      await e.start();
      await e.type(["i"]);
      await e.type("zzz");
      assert.equal((await e.seen()).text, TEXT, "typing after i changes nothing");

      // the file read again from disk still lands in it (the app's reload), and the keys go on after it
      await reloaded(chrome, `${keys}-ro`);
      // the editor of the same text that can be edited still edits: the guard is the read-only one's alone
      await rw.start();
      await rw.type([keys === "vim" ? "x" : "d"]);
      assert.notEqual((await rw.seen()).text, TEXT, "a delete deletes in an editor that can be edited");
      assert.equal(await rw.hint(), null);
    } finally {
      await chrome.close();
    }
  });
}

test("standard keys: a read-only file moves and selects with the arrows, and refuses typing, with the hint", {
  skip: NO_CHROMIUM,
  timeout: 180_000,
}, async () => {
  const chrome = await openChromium("readonly-standard", { width: 700, height: 1000 });
  try {
    await chrome.navigate(await chrome.bundle("test/editor/readOnlyKeys.page.tsx"));
    assert.ok(
      await chrome.until("Object.keys(window.views).length >= 5 && Object.values(window.views).every(Boolean)"),
    );
    const e = editor(chrome, "standard-ro");
    assert.equal(await chrome.ev<boolean>(`window.views["standard-ro"].state.readOnly`), true, "state.readOnly");
    // the hint is read out politely and is not a `status` region: an app's own ones stay the only ones in the editor
    assert.equal(
      await chrome.ev<string>(`document.querySelector("#standard-ro .pb-readonly-hint").getAttribute("aria-live")`),
      "polite",
    );
    assert.equal(await chrome.ev<number>(`document.querySelectorAll("#standard-ro [role=status]").length`), 0);
    await e.start();
    await e.type(["ArrowRight", "ArrowRight", "ArrowDown"]);
    assert.deepEqual([(await e.seen()).line, (await e.seen()).col], [2, 2]);
    await e.type(["ArrowRight", "ArrowRight"], 8); // Shift: select
    assert.equal((await e.selected()).length, 2, "Shift+arrows select");
    for (const key of ["x", "Backspace", "Delete", "Enter"]) {
      await e.clearHint();
      await e.type([key]);
      assert.equal((await e.seen()).text, TEXT, `${key}: the text is as it was`);
    }
    // what the page shows is what the state holds: a refused key leaves no letter in the text on screen
    const shown = await chrome.ev<string>(`window.views["standard-ro"].contentDOM.textContent`);
    assert.ok(shown.startsWith("line1 alpha beta gammaline2 alpha"), shown.slice(0, 80));
    await e.clearHint();
    await e.type(["z"], MOD);
    assert.equal(await e.hint(), READ_ONLY_HINT, "undo says it");
  } finally {
    await chrome.close();
  }
});
