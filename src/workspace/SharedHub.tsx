// One hub identity and one set of destinations across the gateway's mounted
// apps. A page reports a location, never a name, colour or target URL.
import { useEffect, useMemo, useState } from "react";
import type { Command } from "../commands/commands.ts";
import type { HubData } from "../hub/HubWindow.tsx";
import { PeopleMenu } from "../people/PeopleMenu.tsx";
import { newId } from "../plainHttp.ts";
import { hubView, sharedHubBase, type HubView, type SharedHub } from "./hubView.ts";
export type { SharedHub } from "./hubView.ts";

/** What the others do in the shared hub, for a page of `app` that shows `path` in it; undefined off such a page, until
 *  the hub first answers, and while it refuses this page. `answers` is false while nothing comes back from the hub (the
 *  computer that shares it is asleep or offline): the People are empty then, and what else is known stays. */
export function useSharedHub(app: string | undefined, path: string | null) {
  const [view, setView] = useState<HubView>();
  const [answers, setAnswers] = useState(true);
  const [id] = useState(() => (app ? newId() : ""));
  const base = app ? sharedHubBase(location.pathname) : undefined;
  useEffect(() => {
    if (!app || !base) return;
    const url = `${base}auth/workspace`;
    const fields = { app, window: id, path: path ?? "" };
    const abort = new AbortController();
    let timer: number | undefined;
    // refused (signed out, perhaps in another tab): asked again only while the page is in front, as it comes there and
    // once a minute, so signing in again brings the people back
    let refused = false;
    async function refresh() {
      refused = false;
      // a refusal is an answer too; from 500 up it is something on the way there, with nothing behind it
      let answered = false;
      try {
        const response = await fetch(url, {
          method: "POST",
          body: new URLSearchParams(fields),
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(7000)]),
        });
        if (response.status === 401 || response.status === 403 || response.status === 404) {
          refused = answered = true;
          if (!abort.signal.aborted) setView(undefined);
        } else {
          if (!response.ok) {
            answered = response.status < 500;
            throw Error();
          }
          const data: HubView = await response.json();
          answered = true;
          if (!abort.signal.aborted)
            setView((old) => (old && JSON.stringify(data) === JSON.stringify(old) ? old : data));
        }
      } catch {
        // Document editing and its recovery channel outlive a roster outage.
        if (!abort.signal.aborted) setView((v) => v && { ...v, people: [] });
      }
      if (abort.signal.aborted) return;
      setAnswers(answered);
      timer = window.setTimeout(refused ? front : refresh, refused ? 60_000 : 2500);
    }
    function front() {
      if (!refused || document.visibilityState !== "visible") return;
      refused = false; // one request at a time: a focus and a visibilitychange come together
      window.clearTimeout(timer);
      void refresh();
    }
    function leave() {
      navigator.sendBeacon(url, new URLSearchParams({ ...fields, leave: "1" }));
    }
    window.addEventListener("pagehide", leave);
    window.addEventListener("focus", front);
    document.addEventListener("visibilitychange", front);
    void refresh();
    return () => {
      window.clearTimeout(timer);
      abort.abort();
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("focus", front);
      document.removeEventListener("visibilitychange", front);
    };
  }, [app, base, path, id]);
  return useMemo(
    () => (view && app && base ? { ...hubView(view, app, base), answers } : undefined),
    [app, base, view, answers],
  );
}

export function HubPeople({ hub, open }: { hub: SharedHub; open: (path: string) => void }) {
  return <PeopleMenu rows={hub.entries} open={open} />;
}

/** What a page of a shared hub asks of the hub itself (paperboat-ui#668). `base`: the hub's address, "/h/<id>/", or the
 *  way to it from the page ("../"). `hubData` and `signOut` are WorkspaceWell's `hubData` and `onSignOut`;
 *  `signOutCommand` is File › Sign out of shared hub. An app that settles unsaved work first gives the command, and the
 *  well, a `run` of its own that ends in `signOut`. */
export function sharedHubPage(base: string): {
  /** What the hub holds, from the Paperboat that shares it. */
  hubData: () => Promise<HubData>;
  /** Paperboat's list as a guest of this hub gets it, for `usePaperboatRows`. */
  list: () => Promise<unknown>;
  /** Leaves the page for the hub's sign-in. */
  signOut: () => void;
  signOutCommand: Command;
} {
  const hub = base.replace(/\/*$/, "/");
  const ask = async (path: string) => {
    const r = await fetch(`${hub}api/launcher/${path}`);
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
    return r.json();
  };
  const signOut = () => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = `${hub}auth/sign-out`;
    document.body.append(form);
    form.submit();
  };
  return {
    hubData: () => ask("overview"),
    list: async () => (await ask("list"))?.rows,
    signOut,
    signOutCommand: {
      id: "file.signOut",
      label: "Sign out of shared hub",
      menu: "file",
      group: "session",
      run: signOut,
    },
  };
}
