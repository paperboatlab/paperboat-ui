import type { PersonState } from "../people/PersonDisc.tsx";
import type { FilePerson } from "../files/FileTree.tsx";
import { filePeople, peopleRows } from "../people/peopleRows.ts";
import { ownerOf, type AppEntry } from "./morph.ts";
import type { SwitchItem } from "./switch.ts";

type Person = {
  actor: string;
  name: string;
  color: number;
  state: PersonState;
  document?: string;
  /** When the connection was lost (ms). */
  since?: number;
};
export type HubView = { id: string; name: string; apps: AppEntry[]; scripts: string[]; people: Person[] };
/** The hub's address, "/h/<id>/", where the page at this path is one that a shared hub serves to a browser. */
export const sharedHubBase = (pathname: string) => pathname.match(/^[/]h[/][a-zA-Z0-9_-]+[/]/u)?.[0];

export function hubView(view: HubView, self: string, base: string) {
  const people = view.people.map(({ document, ...p }) => ({ ...p, path: document }));
  const entries = peopleRows(people);
  const visible = new Map<string, FilePerson>();
  for (const { personId, disc } of entries) {
    const prev = visible.get(personId);
    if (!prev || disc.state === "here" || (prev.state === "lost" && disc.state === "away")) visible.set(personId, disc);
  }
  const targets: Extract<SwitchItem, { kind: "app" }>[] = view.apps
    .filter((a) => a.name !== self)
    .map((a) => ({ kind: "app", app: a.name, url: base + a.name + "/" }));
  function destination(path: string) {
    const owner = ownerOf(path, view.apps)?.name ?? "malachite";
    if (owner === "julix" && !view.scripts.includes(path)) return;
    if (owner === self || !view.apps.some((a) => a.name === owner)) return;
    return base + owner + "/?open=" + encodeURIComponent(path);
  }
  return {
    id: view.id,
    name: view.name,
    scripts: view.scripts,
    files: filePeople(people),
    entries,
    visible: [...visible.values()],
    targets,
    labels: Object.fromEntries(view.apps.map((a) => [a.name, a.label])),
    destination,
  };
}
/** `useSharedHub`'s: the hub's view, and whether the hub answers. */
export type SharedHub = ReturnType<typeof hubView> & { answers: boolean };
