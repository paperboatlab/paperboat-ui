import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { windowRules } from "../src/window-rules.js";

test("only the kit's type rules give a window a size or a scroll", () => {
  assert.deepEqual(windowRules(path.join(import.meta.dirname, "../src")), [
    // the Hub window is one column, so its middle scrolls though its box is a finder's
    "ui.css: .dialog { width, max-height, overflow }",
    "ui.css: .dialog.question { max-width }",
    "ui.css: .dialog.form { max-width }",
    "ui.css: .dialog.sheet { max-width }",
    "ui.css: .dialog.finder { max-width, height }",
    "ui.css: .dialog:is(.question, .form, .sheet, .finder) { max-width }",
    "ui.css: .dialog-body { min-height }",
    "ui.css: .dialog-body[data-overflows] { overflow }",
    "ui.css: .pb-float { overflow }",
    "ui.css: .pb-float-body { min-height, overflow }",
    "ui.css: .dialog:is(.finder, .workbench) { overflow }",
    "ui.css: .dialog.workbench { width, height, max-height }",
    // a window with slots: its frame, the finder's own height, and in a narrow window the list over the work
    "ui.css: .dialog.frame { overflow }",
    "ui.css: .dialog.frame.finder { height }",
    "ui.css: .dialog.frame.finder.open-file { min-height }",
    "ui.css: .dialog.frame > .dialog-body { overflow }",
    "ui.css: .dialog.frame > .dialog-body { overflow }",
    "ui.css: .dialog.frame > .dialog-body > .pb-win-list { max-height }",
    "ui.css: .dialog.frame > .dialog-body > .bay.pb-win-work { min-height }",
    "ui.css: .dialog.frame.sheet > .dialog-body { overflow }",
    "ui.css: .dialog.frame.sheet > .dialog-body > .bay.pb-win-work { min-height }",
  ]);
});

test("an app's rule that sizes a window, by its class or by the kit's, is found", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "window-rules-"));
  try {
    fs.mkdirSync(path.join(dir, "views"));
    fs.writeFileSync(
      path.join(dir, "views/Mask.tsx"),
      `export const Mask = () => (
        <Dialog
          type="sheet"
          title="Mask"
          onClose={() => {}}
          actions={<><button className="key">Close</button></>}
          className={["mask-dialog", wide && "mask-wide"].filter(Boolean).join(" ")}
        />
      );
      export const Tune = () => <FloatingWindow name="t" title="Tune" className="tune" onClose={x} />;`,
    );
    fs.writeFileSync(
      path.join(dir, "app.css"),
      `/* .dialog { width: 1px } */
      .mask-dialog { width: min(900px, 94vw); color: red; }
      .mask-dialog .preview { width: 10px; }   /* what is in it sizes itself */
      .key { width: 3px; }
      @media (max-width: 600px) { .tune, .dialog.mask-wide > .dialog-body { max-height: 50vh; overflow-y: auto } }
      .dialog.sheet:not(.other) { min-width: 0 }
      .dialog::-webkit-scrollbar { width: 4px }
      .dialog.frame .pb-win-list { width: 300px }   /* a slot is the window's */
      .toast:has(.dialog) { width: 9px }
      @keyframes in { from { width: 0 } }`,
    );
    assert.deepEqual(windowRules(dir), [
      "app.css: .mask-dialog { width }",
      "app.css: .tune { max-height, overflow-y }",
      "app.css: .dialog.mask-wide > .dialog-body { max-height, overflow-y }",
      "app.css: .dialog.sheet:not(.other) { min-width }",
      "app.css: .dialog.frame .pb-win-list { width }",
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
