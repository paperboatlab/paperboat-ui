// A hub on a server, part of demo/hub.html: `?people` is its host's Hubs window (the groups, People, Invite…), and
// `?people=guest` the hub's own window as a guest's browser draws it. The people are made up and kept here; an app has
// them from `useHubPeople`.
import { useRef, useState } from "react";
import { Tabs } from "../src/controls/controls.tsx";
import { Toasts, useToasts } from "../src/feedback/Toasts.tsx";
import {
  HubButton,
  HubHead,
  HubInvite,
  HubList,
  HubPeopleTab,
  HubWindow,
  type HubInvitation,
  type HubPeopleData,
  type HubPeopleState,
} from "../src/hub/index.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";

const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const PEOPLE: HubPeopleData["people"] = [
  { id: "mika", name: "Mika", color: 1, role: "host", may: "run", here: [{ app: "paperboat", file: null }] },
  { id: "ada", name: "Ada", color: 2, role: "guest", may: "edit", here: [{ app: "malachite", file: null }] },
  { id: "jonas", name: "Jonas", color: 3, role: "guest", may: "edit", here: [], seen: soon(-2) },
];

/** What `useHubPeople` holds, kept in this page. */
function usePretend(me: string): HubPeopleState {
  const [people, setPeople] = useState(PEOPLE);
  const [invitations, setInvitations] = useState<HubInvitation[]>([
    {
      id: "class",
      link: "https://furuta-lab.example.ts.net/join#ABCD-EFGH-JKMN",
      many: true,
      may: "edit",
      until: soon(7),
      used: 1,
      looked: true,
    },
  ]);
  const kept = useRef(invitations);
  kept.current = invitations;
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const change = (id: string, more: Partial<HubInvitation>) =>
    setInvitations((all) => all.map((i) => (i.id === id ? { ...i, ...more } : i)));
  const data = { me, people, invitations: me === "mika" ? invitations : [] };
  return {
    data,
    held,
    hold: (id, on) => setHeld((old) => new Set(on ? [...old, id] : [...old].filter((x) => x !== id))),
    refresh: async () => data,
    actions: {
      invite: async ({ many, may, days }) => {
        const made: HubInvitation = {
          id: crypto.randomUUID(),
          link: "https://furuta-lab.example.ts.net/join#WXYZ-2345-6789",
          many,
          may,
          until: days === null ? null : soon(days),
          used: 0,
          looked: false,
        };
        setInvitations((all) => [...all, made]);
        return made;
      },
      change: async (id, { days, ...ask }) => {
        const more = { ...ask, ...(days === undefined ? {} : { until: days === null ? null : soon(days) }) };
        // from the newest: the window sends one change after the other, before this page has drawn the last
        const now = { ...kept.current.find((i) => i.id === id)!, ...more };
        kept.current = kept.current.map((i) => (i.id === id ? now : i));
        change(id, more);
        return now;
      },
      takeBack: async (id) => setInvitations((all) => all.filter((i) => i.id !== id)),
      setMay: async (id, may) => setPeople((all) => all.map((p) => (p.id === id ? { ...p, may } : p))),
      remove: async (id) => {
        setPeople((all) => all.filter((p) => p.id !== id));
        // Jonas came with the link for several people, which still lets people in
        return id === "jonas" ? invitations.find((i) => i.id === "class") : undefined;
      },
    },
  };
}

const HUB = {
  id: "furuta",
  name: "Furuta Lab",
  place: "server" as const,
  path: "~/Hubs/Furuta Lab",
  address: "furuta-lab.example.ts.net",
};

export function ServerHub({ guest }: { guest: boolean }) {
  useTheme((new URLSearchParams(location.search).get("theme") as Theme) || "light");
  const people = usePretend(guest ? "ada" : "mika");
  const { toasts, dismiss } = useToasts();
  const [pick, setPick] = useState(HUB.id);
  const [tab, setTab] = useState<"overview" | "people">("people");
  const [open, setOpen] = useState(true);
  return (
    <div
      style={{
        minHeight: "100vh",
        boxSizing: "border-box",
        padding: 20,
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "var(--size-sm)/1.45 var(--font-sans)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
        <HubButton hub={HUB} nameOnly={guest} managerOpen={guest ? open : undefined} onClick={() => setOpen(true)} />
      </div>
      {guest ? (
        open && <HubWindow name={HUB.name} where="shared hub" people={people} onClose={() => setOpen(false)} />
      ) : (
        <div
          style={{ display: "grid", gridTemplateColumns: "264px minmax(0, 560px)", gap: 14, justifyContent: "center" }}
        >
          <HubList
            chosen={pick}
            onChoose={setPick}
            rows={[
              { id: "notes", name: "Pendulum Notes", place: "local", sub: "~/Documents/Pendulum Notes" },
              { id: HUB.id, name: HUB.name, place: "server", people: people.data?.people.length, active: true },
            ]}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Tabs
              label="Hub"
              value={tab}
              onChange={setTab}
              tabs={[
                { value: "overview", label: "Overview" },
                { value: "people", label: "People", count: people.data?.people.length },
              ]}
            />
            <HubHead name={HUB.name} status={{ state: "live", label: "active" }}>
              <HubInvite people={people} />
            </HubHead>
            {tab === "people" && <HubPeopleTab hub={HUB.name} people={people} />}
          </div>
        </div>
      )}
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
