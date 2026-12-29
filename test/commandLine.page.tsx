// The page commandLineBrowser.test.ts opens in Chromium: a long command in a narrow place, with its Copy and without.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { CommandLine } from "../src/index.ts";

const COMMAND = "paperboat pack stations/furuta-rig --note 'two  spaces' --output dist/furuta-rig-0.1.0.pst";

createRoot(document.getElementById("root")!).render(
  <div style={{ width: 320 }}>
    <CommandLine lead="In a terminal" command={COMMAND} />
    <CommandLine command={COMMAND} copy={false} />
  </div>,
);
