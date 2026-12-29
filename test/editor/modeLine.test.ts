import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// Vim's and Helix's status line in Chromium (modeLine.page.tsx): one row under the code, in the editor's flow, and
// still one row while a `:` command, a `/` search or a macro recording is typed, from 200 px down to 100.
// Skipped where no Chromium is installed (CHROME names one).
test("the mode line is one row under the code, never over it", {
  skip: NO_CHROMIUM,
  timeout: 180_000,
}, async () => {
  const chrome = await openChromium("mode-line", { width: 1400, height: 600 });
  const { ev } = chrome;
  try {
    const url = await chrome.bundle("test/editor/modeLine.page.tsx");
    const type = async (key: string) => {
      await chrome.key(key);
      await sleep(50);
    };

    // each width a fresh page: 200 px (Julix), 140 px (Julix at 125 %), 120 and 100 px (the narrowest pane)
    for (const px of [200, 140, 120, 100]) {
      await chrome.navigate(`${url}?w=${px}`);
      for (let i = 0; i < 50 && !(await ev<number>('document.querySelectorAll(".cm-panels-bottom").length')); i++)
        await sleep(100);
      for (const box of ["vim-fixed", "vim-auto", "helix-fixed", "helix-auto"]) {
        // a fixed editor scrolled to its end; a cell left at its top, its end out of sight below (where a sticky
        // line would sit over its code)
        await ev(
          `(() => { const b = document.getElementById("${box}"); b.querySelector(".cm-content").focus(); b.scrollTop = 0; b.querySelector(".cm-scroller").scrollTop = 1e6; })()`,
        );
        await sleep(300);
        // the mode; a `:` command; a `/` search (to "30", the last line: the code stays scrolled to its end); in Vim,
        // a macro recording with a key typed
        const steps = [
          ["mode", ""],
          ["command", ":w"],
          ["search", "/30"],
          ...(box.startsWith("vim") ? [["recording", "qad"]] : []),
        ];
        for (const [step, keys] of steps) {
          for (const k of keys) await type(k);
          const m = await ev<{
            height: number;
            panel: number[];
            editor: number[];
            lastLine: number[];
            last: string;
            typing: boolean;
            seen: number;
            prompt: number;
            eight: number;
            sticksOut: number;
            text: string;
          }>(`(() => {
            const b = document.getElementById("${box}"), r = (e) => { const x = e.getBoundingClientRect(); return [x.top, x.bottom]; };
            const panel = b.querySelector(".cm-panels-bottom"), lines = b.querySelectorAll(".cm-line"), input = panel.querySelector("input");
            // what shows of a box: inside the row and inside whatever clips it
            const shown = (box, from) => { let { left, right } = box;
              for (let e = from; e && e !== panel.parentElement; e = e.parentElement) if (e === panel || getComputedStyle(e).overflowX !== "visible") { const x = e.getBoundingClientRect(); left = Math.max(left, x.left); right = Math.min(right, x.right); }
              return Math.max(0, right - left); };
            const seen = input ? shown(input.getBoundingClientRect(), input.parentElement) : 0;
            // the prompt before the input: Vim's ":" or "/" (a text node), Helix's ":" or "search:" (a span)
            const before = input?.parentElement.firstChild, range = document.createRange();
            if (before) range.selectNodeContents(before.nodeType === 3 ? input.parentElement : before);
            const prompt = before ? shown(before.nodeType === 3 ? (range.setEnd(before, before.length), range.getBoundingClientRect()) : before.getBoundingClientRect(), before.nodeType === 3 ? input.parentElement : before) : 0;
            const font = input && getComputedStyle(input).font, c = document.createElement("canvas").getContext("2d"); if (font) c.font = font;
            return { height: panel.getBoundingClientRect().height, panel: r(panel), editor: r(b.querySelector(".cm-editor")), lastLine: r(lines[lines.length - 1]), last: lines[lines.length - 1].textContent,
              typing: !!input, seen, prompt, eight: font ? c.measureText("00000000").width : 0, sticksOut: panel.scrollWidth - panel.clientWidth, text: panel.innerText };
          })()`);
          const at = `${px} px, ${box}, ${step}: ${JSON.stringify(m)}`;
          // Helix's box of help and completions: not there while empty, there for a `:` command
          if (box.startsWith("helix") && step !== "search")
            assert.equal(
              await ev(`!!document.querySelector("#${box} .cm-hx-command-popup")?.getClientRects().length`),
              step === "command",
              `the \`:\` box: ${at}`,
            );
          assert.equal(
            m.typing,
            step === "command" || step === "search",
            `the \`:\` or \`/\` line open while typed: ${at}`,
          );
          // 8 characters from 140 px; the narrowest panes keep 3 in sight (the input clipped to the row)
          if (m.typing)
            assert.ok(
              m.seen >= (px >= 140 ? m.eight : (m.eight * 3) / 8) - 0.5,
              `room for the characters typed: ${at}`,
            );
          if (m.typing)
            assert.ok(m.prompt >= m.eight / 8 - 0.5, `the \`:\` or \`/\` in sight before what is typed: ${at}`);
          if (step === "recording")
            assert.match(m.text, /recording @a\s+d$/, `the keys typed beside "recording @a": ${at}`);
          assert.equal(m.last, "x30 = 30", `the code's last line in sight: ${at}`);
          assert.ok(m.height <= 22, `one row (21 px), never two: ${at}`);
          assert.ok(m.sticksOut <= 0, `nothing sticks out of the row: ${at}`);
          assert.ok(m.panel[0] >= m.lastLine[1] - 0.5, `under the last line: ${at}`);
          assert.ok(m.panel[1] <= m.editor[1] + 0.5, `inside the editor: ${at}`);
          for (const k of step === "recording" ? ["Escape", "q"] : ["Escape", "Escape"]) await type(k);
        }
      }
    }
  } finally {
    await chrome.close();
  }
});
