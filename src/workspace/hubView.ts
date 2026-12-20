import type { PersonState } from "../people/PersonDisc.tsx";
import type { FilePerson } from "../files/FileTree.tsx";
import { ownerOf, type AppEntry } from "./morph.ts";
import type { SwitchItem } from "./switch.ts";

type Person = { actor: string; name: string; color: number; state: PersonState; document?: string };
export type HubView = { id: string; name: string; apps: AppEntry[]; scripts: string[]; people: Person[] };
export function hubView(view: HubView, self: string, base: string) {
  const others = view.people.map((p) => p.name);
  const files: Record<string, FilePerson[]> = Object.create(null);
  const visible = new Map<string, FilePerson>();
  const entries = view.people.map((p) => {
    const location = p.document ?? "In the hub";
    const place = p.state === "lost" ? "Disconnected · " + location : location;
    const disc: FilePerson = {
      id: p.actor,
      name: p.name,
      color: p.color,
      state: p.state,
      others,
      label: p.name + " · " + place,
    };
    if (p.document) (files[p.document] ??= []).push(disc);
    const prev = visible.get(p.actor);
    if (!prev || p.state === "here" || (prev.state === "lost" && p.state === "away")) visible.set(p.actor, disc);
    return { path: p.document, place, disc };
  });
  const targets: SwitchItem[] = view.apps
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
    files,
    entries,
    visible: [...visible.values()],
    targets,
    labels: Object.fromEntries(view.apps.map((a) => [a.name, a.label])),
    destination,
  };
}
export type SharedHub = ReturnType<typeof hubView>;
