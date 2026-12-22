// Test page for workspaceWellBrowser.test.ts: the bar's workspace well in every form the apps draw it (a folder or a hub,
// with and without the Files key, and the shared session's one control, as Malachite, Simplicial and Julix pass it),
// and the Hub pill in each of its states. Data is synthetic.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { ConnectHub, HubButton, type Hub, type RecentHubItem } from "../src/hub/index.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { AskOpen, WorkspaceWell, type Workspace } from "../src/workspace/index.ts";

const q = new URLSearchParams(location.search);
const theme = q.get("theme") === "dark" ? "dark" : "light";

const HUBS: Hub[] = [{ id: "h1", name: "Furuta Lab", place: "local", path: "~/hubs/furuta-lab" }];
// the hubs a Connect to a hub dialog lists: one on this computer, a remote one, one a sync app keeps (its cloud)
const CONNECT: Hub[] = [
  ...HUBS,
  { id: "r1", name: "Pump Study", place: "remote", path: "hub.example.org:4100", remoteStatus: "available" },
  { id: "c1", name: "Tank Rig", place: "google-drive", path: "My Drive/Paperboat/tank-rig" },
];
const RECENT: RecentHubItem[] = [
  { id: "h1", name: "Furuta Lab", place: "local", path: "~/hubs/furuta-lab", lastConnectedLabel: "2 h ago" },
  { id: "r1", name: "Pump Study", place: "remote", address: "hub.example.org:4100", lastConnectedLabel: "yesterday" },
];
const FOLDER: Workspace = { kind: "folder", root: "/home/me/projects/tank-level", name: "tank-level" };
const HUB: Workspace = { kind: "hub", root: "/home/me/hubs/furuta-lab", name: "Furuta Lab", hub: "h1" };
const none = () => {};

const Well = ({ workspace, ...more }: { workspace: Workspace } & Record<string, unknown>) => (
  <WorkspaceWell workspace={workspace} recent={[]} hubs={HUBS} onOpenFolder={none} onClose={none} {...more} />
);

// each form in a bar, as the apps pass it
const FORMS: [string, string, Record<string, unknown> & { workspace: Workspace }][] = [
  ["alone", "A folder, no Files key", { workspace: FOLDER }],
  ["hub-alone", "A hub, no Files key", { workspace: HUB }],
  ["folder-files", "A folder, with the Files key (desktop)", { workspace: FOLDER, onFiles: none }],
  ["hub-files", "A hub, with the Files key (desktop)", { workspace: HUB, onFiles: none }],
  [
    "shared",
    "A hub in a shared session: one control (onFiles and onHubFiles)",
    { workspace: HUB, onFiles: none, onHubFiles: none },
  ],
];
const PILLS: [string, string, Parameters<typeof HubButton>[0]][] = [
  ["pill-connect", "Hub pill: not connected", { hub: null }],
  ["pill-peek", "Hub pill: with its Recently connected hubs peek", { hub: HUBS[0], recentHubs: RECENT }],
  ["pill-local", "Hub pill: a hub on this computer", { hub: HUBS[0] }],
  ["pill-missing", "Hub pill: the folder is missing", { hub: HUBS[0], missing: true }],
  [
    "pill-remote",
    "Hub pill: a remote hub",
    { hub: { id: "r1", name: "Furuta Lab", place: "remote", path: "hub.example.org:4100", remoteStatus: "available" } },
  ],
];

// ?show=connect or ?show=ask: the Connect to a hub dialog, or the Open asks dialog, over the page
const show = q.get("show");

function Page() {
  useTheme(theme);
  return (
    <div style={{ padding: 16, display: "grid", gap: 14, background: "var(--surface-ground)", width: 560 }}>
      {FORMS.map(([id, label, props]) => (
        <div key={id} style={{ display: "grid", gap: 4 }}>
          <small style={{ color: "var(--text-muted)", font: "11px var(--font-sans)" }}>{label}</small>
          <div className="win" style={{ display: "block", height: "auto" }}>
            <header id={`form-${id}`} className="bar">
              <Well {...props} />
            </header>
          </div>
        </div>
      ))}
      {PILLS.map(([id, label, props]) => (
        <div key={id} style={{ display: "grid", gap: 4 }}>
          <small style={{ color: "var(--text-muted)", font: "11px var(--font-sans)" }}>{label}</small>
          <div className="win" style={{ display: "block", height: "auto" }}>
            <header id={`form-${id}`} className="bar">
              <HubButton {...props} />
            </header>
          </div>
        </div>
      ))}
      {show === "connect" && (
        <ConnectHub app="Simplicial" hubs={CONNECT} onConnect={none} onNew={none} onClose={none} />
      )}
      {show === "ask" && (
        <AskOpen
          what="a flow or a station"
          types={["psf", "pst"]}
          hubs={CONNECT.length}
          onLocal={none}
          onConnect={none}
          onClose={none}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
