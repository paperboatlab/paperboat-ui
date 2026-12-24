// Test page for hubOverviewBrowser.test.ts: renders HubOverview and HubButton across wide/narrow containers
// and light/dark themes in Chromium.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { useTheme } from "../src/theme/theme.tsx";
import { Dialog } from "../src/dialogs/Dialog.tsx";
import { HubButton, HubOverview, type Hub, type RecentHubItem } from "../src/hub/index.ts";

const q = new URLSearchParams(location.search);
const theme = q.get("theme") === "dark" ? "dark" : "light";

const RECENT_HUBS: RecentHubItem[] = [
  { id: "1", name: "tank-lab", place: "local", path: "~/hubs/tank-lab", lastConnectedLabel: "2 h ago" },
  {
    id: "r1",
    name: "lab-cluster",
    place: "remote",
    address: "hub.example.org:4100",
    lastConnectedLabel: "yesterday",
  },
];

const REMOTE_HUB: Hub = {
  id: "r1",
  name: "lab-cluster",
  place: "remote",
  path: "very-long-remote-cluster.internal.example.org:8443",
  address: "very-long-remote-cluster.internal.example.org:8443",
  remoteStatus: "connecting",
};

// 60 characters: longer than any slot the bar gives the pill
const LONG_NAME = "thermal-rig-pump-characterisation-campaign-winter-2026-bravo";
const LONG_LOCAL: Hub = { id: "l3", name: LONG_NAME, place: "local", path: "~/hubs/thermal-rig" };
const LONG_REMOTE: Hub = { ...REMOTE_HUB, id: "r3", name: LONG_NAME };

function Page() {
  useTheme(theme);
  const [managerOpen, setManagerOpen] = useState(false);
  const [escapes, setEscapes] = useState(0);
  return (
    <div
      style={{
        padding: 16,
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: 16,
        background: "var(--surface-ground)",
        minHeight: "100vh",
        boxSizing: "border-box",
      }}
    >
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minWidth: 0 }}>
        <div id="pill-wide" style={{ minWidth: 0 }}>
          <HubButton
            hub={REMOTE_HUB}
            recentHubs={RECENT_HUBS}
            managerOpen={managerOpen}
            onClick={() => setManagerOpen(true)}
          />
        </div>
        <button id="toggle-mgr" type="button" className="key sm" onClick={() => setManagerOpen((v) => !v)}>
          {managerOpen ? "close" : "open"}
        </button>
      </header>
      {managerOpen && (
        <Dialog title="Hub Manager" onClose={() => setManagerOpen(false)}>
          <p>Manage hubs</p>
        </Dialog>
      )}
      <div id="pill-local-missing">
        <HubButton hub={{ id: "l2", name: "old-rig", place: "local", path: "~/hubs/old-rig" }} missing />
      </div>
      {/* room for the name and the status but not the address: 231px is all of them with the address gone */}
      <div id="pill-narrow" style={{ width: 240, minWidth: 0 }}>
        <HubButton hub={REMOTE_HUB} recentHubs={RECENT_HUBS} />
      </div>
      <div id="pill-long-local" style={{ width: 220, minWidth: 0 }}>
        <HubButton hub={LONG_LOCAL} />
      </div>
      <div id="pill-long-missing" style={{ width: 220, minWidth: 0 }}>
        <HubButton hub={LONG_LOCAL} missing />
      </div>
      <div id="pill-long-remote" style={{ width: 220, minWidth: 0 }}>
        <HubButton hub={LONG_REMOTE} />
      </div>
      <input
        id="elsewhere"
        aria-label="Elsewhere"
        data-escapes={escapes}
        onKeyDown={(e) => e.key === "Escape" && setEscapes((n) => n + 1)}
      />
      <HubOverview
        counts={{ notes: 18, models: 0, runs: 7, media: 3, others: 2 }}
        now={new Date("2026-12-21T16:00:00Z")}
        recent={[
          { path: "a/notes/overview.md", modifiedAt: "2026-12-21T15:30:00Z" },
          { path: "b/notes/overview.md", modifiedAt: "2026-12-21T14:20:00Z" },
          {
            path: "very/deep/nested/department/thermal-rig/simulations/pump-sweep/unbroken_long_filename_without_spaces_v14.pbr",
            modifiedAt: "2026-12-20T18:30:00Z",
            container: "results",
          },
        ]}
        onOpenFile={() => {}}
      />
      {/* an app may lay it out in a row: it takes the width there too */}
      <div id="in-row" style={{ display: "flex" }}>
        <HubOverview />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
