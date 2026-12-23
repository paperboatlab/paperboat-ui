// Test page for workspaceWellBrowser.test.ts: the bar's workspace well in every form the apps draw it (a folder or a hub,
// with and without onFiles, and a shared hub's page, whose menu has only the sign-out), an app's own pair of its shape
// (`.well-pair`), and the Hub pill in each of its states. Data is synthetic.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { HubButton, type Hub, type RecentHubItem } from "../src/hub/index.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { AskOpen, WorkspaceWell, type Workspace } from "../src/workspace/index.ts";

const q = new URLSearchParams(location.search);
const theme = q.get("theme") === "dark" ? "dark" : "light";

const HUBS: Hub[] = [{ id: "h1", name: "Furuta Lab", place: "local", path: "~/hubs/furuta-lab" }];
const RECENT: RecentHubItem[] = [
  { id: "h1", name: "Furuta Lab", place: "local", path: "~/hubs/furuta-lab", lastConnectedLabel: "2 h ago" },
  { id: "r1", name: "Pump Study", place: "remote", address: "hub.example.org:4100", lastConnectedLabel: "yesterday" },
];
// a hub whose hub.toml can't be read, with a problem as long as Paperboat's real ones (113 characters), beside a good one
const LONG_PROBLEM =
  "hub.toml isn't valid TOML (expected a key at line 3, column 14, found a string): fix it, then change its settings";
const TROUBLE: Hub[] = [
  { id: "t1", name: "long-rig", place: "local", path: "~/hubs/long-rig", missing: true, problem: LONG_PROBLEM },
  { id: "t2", name: "pump-rig", place: "local", path: "~/hubs/pump-rig" },
];
const FOLDER: Workspace = { kind: "folder", root: "/home/me/projects/tank-level", name: "tank-level" };
const HUB: Workspace = { kind: "hub", root: "/home/me/hubs/furuta-lab", name: "Furuta Lab", hub: "h1" };
const LONG_RIG: Workspace = { kind: "hub", root: "/home/me/hubs/long-rig", name: "long-rig", hub: "t1" };
const none = () => {};
// what the presses called, for the keyboard test
const ran: string[] = ((window as unknown as { ran: string[] }).ran = []);
const files = () => void ran.push("files");
// a shared hub's page in a browser: no hub list, no local folder, the hub's name for its root
const sharedHub = (name: string): Workspace => ({ kind: "hub", root: name, name, hub: "h1" });
const SHARED = {
  onFiles: files,
  hubs: [],
  onClose: undefined,
  onSignOut: () => void ran.push("signOut"),
  hubData: async () => ({
    holds: { notes: 3, runs: 1, models: 2, files: 9, bytes: 2048 },
    fileTypes: { notes: 3, models: 2, runs: 1, media: 0, others: 3 },
    recent: [],
  }),
};
const LONG_NAME = "Furuta Lab, rotary inverted pendulum swing-up and balance, spring term";

const Well = ({ workspace, ...more }: { workspace: Workspace } & Record<string, unknown>) => (
  <WorkspaceWell workspace={workspace} recent={[]} hubs={HUBS} onOpenFolder={none} onClose={none} {...more} />
);

// each form in a bar, as the apps pass it
const FORMS: [string, string, Record<string, unknown> & { workspace: Workspace }][] = [
  ["alone", "A folder, no onFiles", { workspace: FOLDER }],
  ["hub-alone", "A hub, no onFiles", { workspace: HUB }],
  ["folder-files", "A folder, with onFiles (desktop)", { workspace: FOLDER, onFiles: files }],
  ["hub-files", "A hub, with onFiles (desktop)", { workspace: HUB, onFiles: files }],
  ["hub-open", "A hub with its files open", { workspace: HUB, onFiles: files, filesOpen: true }],
  ["shared", "A shared hub's page", { workspace: sharedHub("Furuta Lab"), ...SHARED }],
  ["shared-long", "A shared hub with a long name", { workspace: sharedHub(LONG_NAME), ...SHARED }],
  ["trouble", "A hub whose hub.toml can't be read: a long problem", { workspace: LONG_RIG, hubs: TROUBLE }],
];
const PAIRS: [string, string, string[]][] = [
  ["pair", "An app's own pair", ["release", "0.12.1"]],
  ["pair-alone", "Its second part on its own", ["0.12.1"]],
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

// ?show=ask: the Open asks dialog over the page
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
      {PAIRS.map(([id, label, parts]) => (
        <div key={id} style={{ display: "grid", gap: 4 }}>
          <small style={{ color: "var(--text-muted)", font: "11px var(--font-sans)" }}>{label}</small>
          <div className="win" style={{ display: "block", height: "auto" }}>
            <header id={`form-${id}`} className="bar">
              <span className="well-pair">
                {parts.map((words) => (
                  <button key={words} type="button" className="well-part">
                    {words}
                  </button>
                ))}
              </span>
            </header>
          </div>
        </div>
      ))}
      {show === "ask" && (
        <AskOpen
          what="a flow or a station"
          types={["psf", "pst"]}
          hubs={2}
          onLocal={none}
          onConnect={none}
          onClose={none}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
