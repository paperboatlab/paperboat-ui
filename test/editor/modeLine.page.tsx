// The page modeLine.test.ts opens in Chromium: Vim and Helix, each in a fixed-height editor (Julix) and in one as
// tall as its text inside a short scrolling box (a Malachite cell: height auto), as wide as `?w=` says.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { DEFAULT_EDITOR_SETTINGS, Editor, languageFor } from "../../src/editor/index.ts";

const text = Array.from({ length: 30 }, (_, i) => `x${i + 1} = ${i + 1}`).join("\n");
const cases = (["vim", "helix"] as const).flatMap((keymap) => [
  { id: `${keymap}-fixed`, keymap, box: { height: 160 }, auto: false },
  { id: `${keymap}-auto`, keymap, box: { height: 160, overflow: "auto" }, auto: true },
]);

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "flex", gap: 16, padding: 16 }}>
    <style>{".auto .pb-editor, .auto .cm-editor, .auto .cm-scroller { height: auto !important; }"}</style>
    {cases.map((c) => (
      <div
        key={c.id}
        id={c.id}
        className={c.auto ? "auto" : undefined}
        style={{
          width: Number(new URLSearchParams(location.search).get("w") ?? 140),
          border: "1px solid var(--line)",
          ...c.box,
        }}
      >
        <Editor
          ariaLabel={c.id}
          language={languageFor("a.jl")}
          settings={{ ...DEFAULT_EDITOR_SETTINGS, keymap: c.keymap }}
          appTheme="light"
          value={text}
        />
      </div>
    ))}
  </div>,
);
