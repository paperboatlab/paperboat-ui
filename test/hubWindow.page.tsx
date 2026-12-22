// Test page for hubWindowBrowser.test.ts: a shared hub's window as a browser tab draws it, in light and dark.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { HubWindow } from "../src/hub/index.ts";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";

createRoot(document.body.appendChild(document.createElement("div"))).render(
  <HubWindow
    name="Furuta Lab"
    where="shared hub"
    load={async () => ({
      holds: { notes: 24, runs: 16, models: 9, files: 60, bytes: 2_600_000 },
      fileTypes: { notes: 24, models: 9, runs: 16, media: 7, others: 4 },
      recent: [
        { path: "notes/swing-up.md", modifiedAt: Date.now() - 60_000, category: "notes" },
        {
          path: "models/rotary-pendulum-with-a-long-file-name.mo",
          modifiedAt: Date.now() - 7_200_000,
          category: "models",
        },
        { path: "runs/2026-12-21-balance/summary.md", modifiedAt: Date.now() - 86_400_000, category: "runs" },
      ],
    })}
    onSignOut={() => {}}
    onClose={() => {}}
  />,
);
