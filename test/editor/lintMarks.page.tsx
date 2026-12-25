// The page lintMarks.test.ts opens in Chromium: an editor whose language's lint finds what `window.found` says, and
// one whose language has no lint. `window.settings` turns the first one's lint off and on.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { DEFAULT_EDITOR_SETTINGS, Editor, languageFor, type Language } from "../../src/editor/index.ts";

const LINES = ["a note here", "a warning here", `a mistake at the end of a long line ${"word ".repeat(40)}`, "nothing"];
const TEXT = LINES.join("\n");
const at = (line: number) => LINES.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
const found = (line: number, severity: "info" | "warning" | "error", message: string) => ({
  from: at(line),
  to: at(line) + 1,
  severity,
  message,
});

const linted: Language = {
  ...languageFor("a.txt"),
  id: "linted",
  lint: async () => [
    found(1, "info", "gain is read once"),
    found(2, "warning", "spare is not used"),
    found(3, "error", "u is not defined"),
  ],
};

function Page() {
  const [lint, setLint] = useState(true);
  (window as unknown as { settings: (lint: boolean) => void }).settings = setLint;
  const appTheme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 8, width: 420 }}>
      {[
        { id: "linted", language: linted },
        { id: "plain", language: languageFor("a.txt") },
      ].map(({ id, language }) => (
        <div key={id} id={id} style={{ height: 240, border: "1px solid var(--line)" }}>
          <Editor
            ariaLabel={id}
            language={language}
            settings={{ ...DEFAULT_EDITOR_SETTINGS, wrap: true, lint }}
            appTheme={appTheme}
            value={TEXT}
          />
        </div>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
