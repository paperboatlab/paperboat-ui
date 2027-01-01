// The people of a hub on a server, kept up to date for its windows: read every few seconds (less often while the page
// is away), with the toast for somebody who joins. The app holds this once for the hub it has open and hands it to the
// People tab, the Invite key and the hub's window.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { kitToast, type KitMessageId } from "../feedback/catalogue.ts";
import type { ToastNews } from "../feedback/toastModel.ts";
import { useLatest } from "../hooks/useLatest.ts";
import { hubPeople, HubRefusal, type HubPeopleClient } from "./hubPeople.ts";
import { newPeople, type HubPeopleData } from "./peopleModel.ts";

export type HubPeopleState = {
  /** Not there yet, or refused: nobody signed in here may read it. */
  data?: HubPeopleData;
  /** Why the last read didn't work. */
  error?: string;
  /** The host took this person out: nothing more is read. */
  gone?: { by: string };
  /** Reads again now. */
  refresh: () => Promise<HubPeopleData | undefined>;
  /** The client's requests, each followed by a fresh read. One that fails is said in a toast; `invite` and `change`
   *  then throw, for their window to keep what it had. */
  actions: Omit<HubPeopleClient, "list" | "leave">;
  /** Invitations that an open window holds: not listed until it closes. */
  held: ReadonlySet<string>;
  hold: (invitation: string, on: boolean) => void;
};

export type HubPeopleOptions = {
  /** The Launcher's own, which signs its requests; else the page's. */
  fetch?: typeof fetch;
  /** `useToasts`' `show`: "Ada has joined", and a change that didn't go through. */
  show?: (toast: ToastNews) => unknown;
};

const EVERY = 3000;
const AWAY = 15_000;
const REFUSED = 60_000;

type Read = { base?: string; data?: HubPeopleData; error?: string; gone?: { by: string } };

/** `base`: the hub's address as `hubPeople` takes it; undefined (no hub on a server): nothing is read. */
export function useHubPeople(base: string | undefined, options: HubPeopleOptions = {}): HubPeopleState | undefined {
  const latest = useLatest(options);
  const client = useMemo(
    () => (base === undefined ? undefined : hubPeople(base, (...a) => (latest.current.fetch ?? fetch)(...a))),
    [base, latest],
  );
  const [read, setRead] = useState<Read>({});
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const known = useRef<{ base?: string; ids: Set<string> }>(undefined);
  const asked = useRef(0);
  const refused = useRef(false);
  const last = useRef<HubPeopleData>(undefined);

  const refresh = useCallback(async () => {
    if (!client) return undefined;
    const n = ++asked.current;
    try {
      const data = await client.list();
      if (n !== asked.current) return data; // a later read is on its way
      refused.current = false;
      // the first read says nothing: they were all there already
      const before = known.current?.base === base ? known.current : undefined;
      if (before)
        for (const p of newPeople(before.ids, data))
          latest.current.show?.(kitToast("kit.msg.hub-joined", { name: p.name }));
      known.current = { base, ids: new Set(data.people.map((p) => p.id)) };
      last.current = data;
      setRead((old) =>
        old.base === base && !old.error && JSON.stringify(old.data) === JSON.stringify(data) ? old : { base, data },
      );
      return data;
    } catch (e) {
      if (n !== asked.current) return undefined;
      const r = e instanceof HubRefusal ? e : new HubRefusal(0);
      refused.current = !!r.gone || r.status === 401 || r.status === 403 || r.status === 404;
      if (r.gone) setRead({ base, gone: r.gone });
      else if (refused.current) setRead({ base, error: r.message });
      // the hub out of reach for a moment: what was read stays
      else setRead((old) => ({ base, data: old.base === base ? old.data : undefined, error: r.message }));
      return undefined;
    }
  }, [client, base, latest]);

  const gone = read.base === base && !!read.gone;
  useEffect(() => {
    if (!client || gone) return;
    let on = true;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const turn = async () => {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      await refresh();
      busy = false;
      if (on) timer = setTimeout(turn, refused.current ? REFUSED : document.hidden ? AWAY : EVERY);
    };
    const front = () => void (document.hidden || turn());
    document.addEventListener("visibilitychange", front);
    window.addEventListener("focus", front);
    void turn();
    return () => {
      on = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", front);
      window.removeEventListener("focus", front);
    };
  }, [client, refresh, gone]);

  const actions = useMemo(() => {
    if (!client) return undefined;
    const named = (id: string) => last.current?.people.find((p) => p.id === id)?.name || "that person";
    const after = async <T>(
      failed: KitMessageId,
      run: (c: HubPeopleClient) => Promise<T>,
      name: string | null = null,
    ): Promise<T> => {
      try {
        return await run(client);
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        latest.current.show?.(kitToast(failed, name === null ? { error } : { name, error }));
        throw e;
      } finally {
        await refresh();
      }
    };
    const quietly = <T>(failed: KitMessageId, run: (c: HubPeopleClient) => Promise<T>, name?: string) =>
      after(failed, run, name).catch(() => undefined);
    return {
      invite: (ask) => after("kit.msg.hub-invitation-not-made", (c) => c.invite(ask)),
      change: (id, ask) => after("kit.msg.hub-invitation-not-changed", (c) => c.change(id, ask)),
      takeBack: (id) => quietly("kit.msg.hub-invitation-not-taken-back", (c) => c.takeBack(id)),
      setMay: (id, may) => quietly("kit.msg.hub-access-not-changed", (c) => c.setMay(id, may), named(id)),
      remove: (id) => quietly("kit.msg.hub-not-removed", (c) => c.remove(id), named(id)),
    } satisfies HubPeopleState["actions"];
  }, [client, refresh, latest]);

  const hold = useCallback((id: string, on: boolean) => {
    setHeld((old) => {
      const next = new Set(old);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  if (!client || !actions) return undefined;
  const mine = read.base === base ? read : {};
  return { data: mine.data, error: mine.error, gone: mine.gone, refresh, actions, held, hold };
}
