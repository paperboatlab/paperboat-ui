// Test page for hubPeopleBrowser.test.ts, served by hubStandIn.ts as the page of a hub on a server: the Hubs window as
// the Launcher draws it from the kit's parts (`?theme=`), and with `?browser` the hub's own window in a browser. The
// bar over them has the hub's pill.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Tabs } from "../src/controls/controls.tsx";
import { Dialog } from "../src/dialogs/Dialog.tsx";
import { Toasts, useToasts } from "../src/feedback/Toasts.tsx";
import { HubButton, HubHead, HubInvite, HubList, HubPeopleTab, HubWindow, useHubPeople } from "../src/hub/index.ts";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") ?? "light";
document.documentElement.dataset.app = "paperboat";
// the base type an app sets on its page, and the Launcher's Hubs window's width
document.head.insertAdjacentHTML(
  "beforeend",
  "<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;font:var(--size-sm)/1.45 var(--font-sans);color:var(--text);background:var(--surface-ground)}.dialog.hubs-test{width:min(860px,92vw)}</style>",
);

function Page() {
  const { toasts, show, dismiss } = useToasts();
  // the page stands at /h/<id>/, the hub's address
  const people = useHubPeople("./", { show })!;
  const [pick, setPick] = useState("furuta");
  const [open, setOpen] = useState(true);
  const browser = q.has("browser");
  const hub = {
    id: "furuta",
    name: "Furuta Lab",
    place: "server" as const,
    path: "~/Hubs/Furuta Lab",
    address: "furuta-lab.example.ts.net",
  };
  return (
    <>
      <div style={{ display: "flex", justifyContent: "center", padding: 12 }}>
        <HubButton hub={hub} nameOnly={browser} managerOpen={open} onClick={() => setOpen(true)} />
      </div>
      {open &&
        (browser ? (
          <HubWindow
            name="Furuta Lab"
            where="shared hub"
            people={people}
            load={async () => ({
              holds: { notes: 24, runs: 16, models: 9, files: 60, bytes: 2_600_000 },
              fileTypes: { notes: 24, models: 9, runs: 16, media: 7, others: 4 },
              recent: [],
            })}
            onSignOut={() => {}}
            onClose={() => setOpen(false)}
          />
        ) : (
          <Dialog type="finder" title="Hubs" className="hubs-test" onClose={() => setOpen(false)}>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 264px) minmax(0, 1fr)", gap: 14 }}>
              <HubList
                chosen={pick}
                onChoose={setPick}
                rows={[
                  { id: "notes", name: "Pendulum Notes", place: "local", sub: "~/Documents/Pendulum Notes" },
                  { id: "bench", name: "Rig Bench", place: "local", sub: "~/Documents/Rig Bench" },
                  {
                    id: "furuta",
                    name: "Furuta Lab",
                    place: "server",
                    people: people.data?.people.length,
                    active: true,
                  },
                ]}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
                <Tabs
                  label="Hub"
                  value="people"
                  onChange={() => {}}
                  tabs={[
                    { value: "overview", label: "Overview" },
                    { value: "people", label: "People", count: people.data?.people.length },
                  ]}
                />
                <HubHead name="Furuta Lab" status={{ state: "live", label: "active" }}>
                  <HubInvite people={people} />
                </HubHead>
                <HubPeopleTab hub="Furuta Lab" people={people} />
              </div>
            </div>
          </Dialog>
        ))}
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </>
  );
}

createRoot(document.body.appendChild(document.createElement("div"))).render(<Page />);
