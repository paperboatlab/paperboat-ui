// One hub identity and one set of destinations across the gateway's mounted
// apps. A page reports a location, never a name, colour or target URL.
import { useEffect, useMemo, useState } from "react";
import { PersonDisc } from "../people/PersonDisc.tsx";
import { MenuKey } from "../menus/Menu.tsx";
import { hubView, type HubView, type SharedHub } from "./hubView.ts";
export type { SharedHub } from "./hubView.ts";

export function useSharedHub(app: string | undefined, path: string | null) {
  const [view, setView] = useState<HubView>();
  const [id] = useState(() => (app ? crypto.randomUUID() : ""));
  const base = app ? location.pathname.match(/^([/]h[/][a-zA-Z0-9_-]+[/])/u)?.[1] : undefined;
  useEffect(() => {
    if (!app || !base) return;
    const url = `${base}auth/workspace`;
    const fields = { app, window: id, path: path ?? "" };
    const abort = new AbortController();
    let timer: number | undefined;
    async function refresh() {
      try {
        const response = await fetch(url, {
          method: "POST",
          body: new URLSearchParams(fields),
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(7000)]),
        });
        if (response.status === 401 || response.status === 403 || response.status === 404) {
          if (!abort.signal.aborted) setView(undefined);
          return;
        }
        if (!response.ok) throw Error();
        const data: HubView = await response.json();
        if (!abort.signal.aborted) setView((old) => (old && JSON.stringify(data) === JSON.stringify(old) ? old : data));
      } catch {
        // Document editing and its recovery channel outlive a roster outage.
        if (!abort.signal.aborted) setView((v) => v && { ...v, people: [] });
      }
      if (!abort.signal.aborted) timer = window.setTimeout(refresh, 2500);
    }
    function leave() {
      navigator.sendBeacon(url, new URLSearchParams({ ...fields, leave: "1" }));
    }
    window.addEventListener("pagehide", leave);
    void refresh();
    return () => {
      window.clearTimeout(timer);
      abort.abort();
      window.removeEventListener("pagehide", leave);
    };
  }, [app, base, path, id]);
  return useMemo(() => (view && app && base ? hubView(view, app, base) : undefined), [app, base, view]);
}

export function HubPeople({ hub, open }: { hub: SharedHub; open: (path: string) => void }) {
  if (!hub.visible.length) return null;
  return (
    <MenuKey
      menu="People"
      label="People"
      plain
      className="key quiet"
      align="end"
      items={hub.entries.map(({ disc, path, place }) => ({
        id: JSON.stringify([disc.id, path]),
        label: disc.name,
        mark: <PersonDisc {...disc} small />,
        meta: place,
        disabled: !path,
        run: () => path && open(path),
      }))}
    >
      {hub.visible.slice(0, 4).map((d) => (
        <PersonDisc key={d.id} {...d} />
      ))}
      {hub.visible.length > 4 && "+" + (hub.visible.length - 4)}
    </MenuKey>
  );
}
