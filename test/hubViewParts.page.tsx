// Test page for hubViewPartsBrowser.test.ts: a hub's head and counts with a long name and path, in light and dark.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { HubHead, HubStats } from "../src/hub/index.ts";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";

createRoot(document.body.appendChild(document.createElement("div"))).render(
  <>
    <HubHead
      name="The rotary pendulum bench of the second floor laboratory"
      status={{ state: "live", label: "active" }}
      facts={["this computer", "~/Documents/benches/second-floor/rotary-pendulum/Furuta Lab", "hub format 3"]}
    >
      <Key size="sm">Close hub</Key>
      <Key size="sm">Forget…</Key>
    </HubHead>
    <HubStats holds={{ notes: 2, runs: 0, models: 1, files: 4, bytes: 887 }} />
  </>,
);
