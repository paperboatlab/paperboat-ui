// What files need, held and installed (paperboat-ui#221): the NeedsNotice's state, the same in every app. A key is
// what is checked (a file, a hub); the app's `check` gives its rows (`paperboat package check` and its words) and its
// `install` runs one; the hook holds the rows per key, runs the installs one after another with each row's work
// (installing, its line, done, refused in `refusedWork`'s words), keeps that work across a check, checks again, and
// hides. Where an install would update other things too (its dry run, `plan`), they are asked about first, in one dialog.
// Articula's useModelNeeds, Simplicial's checkFile and installNeeds, and Malachite's installNeed, once.
import { createElement, type ReactNode, useCallback, useRef, useState } from "react";
import { reopenLines, reopenSentence } from "../offers/appOfferModel.ts";
import { PackageOffer } from "../offers/PackageOffer.tsx";
import {
  installName,
  keepWork,
  mergedChanges,
  needShown,
  planChanges,
  type PlanChanges,
  refusedWork,
  type NeedRow,
} from "./needs.ts";

/** What the app does for the hook. */
export type NeedsCalls<T extends NeedRow, C> = {
  /** The rows for a key, in the app's words; null (or a throw): nothing to say (no Paperboat, no answer), the rows as
   *  they were. */
  check: (key: string, ctx: C) => Promise<T[] | null>;
  /** One row's install, to its end; a refusal throws the CLI's words. `line` says its latest line ("installing control
   *  0.3.1: <line>"), `say` a row's words in full while it goes on (Articula's "installed 2.0 · loading IBPSA…").
   *  `apps` (with `plan`) are the apps to update before it, as the person agreed.
   *  Returns the done row's words ("installed 0.3.1" by default), or false: nothing was installed and the row is as it
   *  was (a question asked again elsewhere). */
  install: (
    row: T,
    work: { line: (line: string) => void; say: (text: string) => void; apps: string[] },
  ) => Promise<string | false | void>;
  /** A row's install's dry run: where it would update other things, they are asked about first (`offer`). */
  plan?: (row: T) => Promise<unknown>;
  /** The key that goes to Paperboat's update, where an app wants a newer Paperboat first; none: the install says why. */
  paperboat?: { key: string; run: () => void };
  /** This app, where an install would update it (by its dry run, `plan`): it isn't updated while it runs. Where the dry
   *  run says `ends` (it had `--reopen`, and Paperboat can), the key updates and opens again, and `install` gets the app
   *  among its `apps`: it runs with `--reopen` and answers false, as this window closes. Else the key opens the Launcher.
   *  `working`: something is still calculating here. */
  app?: { id: string; label: string; open: () => void; working?: () => boolean };
  /** After installs of which one went in: by default the key is checked again 1.5 s later (the ticks a moment, then a
   *  met row goes, and the notice once all are). Simplicial restarts its station instead. */
  after?: (key: string, ctx: C) => void;
};

/** A key's rows: every row of its check (`rows`), and `hidden` until it is asked again. */
export type NeedsEntry<T extends NeedRow, C> = { key: string; ctx: C; rows: T[]; hidden: boolean };

export type Needs<T extends NeedRow, C> = {
  /** Every key asked and not dropped, in the order its rows last came. */
  entries: NeedsEntry<T, C>[];
  /** The notices to show: the keys not hidden with a row to show, each with the rows its notice shows (`needShown`). */
  notices: NeedsEntry<T, C>[];
  /** Whether a key has been asked (and not dropped). */
  has: (key: string) => boolean;
  /** Check a key (a file opened): its notice shows again if it was hidden. */
  ask: (key: string, ctx: C) => void;
  /** Rows that came another way (a server's answer), held as a check's. */
  put: (key: string, ctx: C, rows: T[]) => void;
  /** Drop every key but these (the files still open): opening one again asks again. */
  keep: (keys: readonly string[]) => void;
  /** Check every key again (a package installed anywhere), or one; not a key with an install at work. */
  recheck: (key?: string) => void;
  /** Install these rows of a key, one after another; true when one went in (then `after`). */
  install: (key: string, rows: T[]) => Promise<boolean>;
  /** Hide a key's notice until it is asked again. */
  hide: (key: string) => void;
  /** The dialog asking about what an install would update, while one is asked: the app draws it. */
  offer: ReactNode;
};

export function useNeeds<T extends NeedRow, C = undefined>(calls: NeedsCalls<T, C>): Needs<T, C> {
  const [entries, setEntries] = useState<NeedsEntry<T, C>[]>([]);
  const now = useRef(entries);
  now.current = entries;
  const callsNow = useRef(calls);
  callsNow.current = calls;
  const live = useRef(new Set<string>());

  // a key's rows: the work kept, moved to the end; dropped meanwhile, nothing
  const hold = useCallback((key: string, ctx: C, rows: T[], unhide: boolean) => {
    if (!live.current.has(key)) return;
    setEntries((all) => {
      const was = all.find((e) => e.key === key);
      return [
        ...all.filter((e) => e.key !== key),
        { key, ctx, rows: keepWork(rows, was?.rows ?? []), hidden: !unhide && !!was?.hidden },
      ];
    });
  }, []);
  const check = useCallback(
    async (key: string, ctx: C, unhide: boolean) => {
      let rows: T[] | null = null;
      try {
        rows = await callsNow.current.check(key, ctx);
      } catch {
        return;
      }
      if (rows) hold(key, ctx, rows, unhide);
    },
    [hold],
  );

  const ask = useCallback(
    (key: string, ctx: C) => {
      live.current.add(key);
      void check(key, ctx, true);
    },
    [check],
  );
  const put = useCallback(
    (key: string, ctx: C, rows: T[]) => {
      live.current.add(key);
      hold(key, ctx, rows, false);
    },
    [hold],
  );
  const keep = useCallback((keys: readonly string[]) => {
    const still = new Set(keys);
    for (const k of [...live.current]) if (!still.has(k)) live.current.delete(k);
    setEntries((all) => (all.every((e) => still.has(e.key)) ? all : all.filter((e) => still.has(e.key))));
  }, []);
  const recheck = useCallback(
    (key?: string) => {
      for (const e of now.current)
        if ((key === undefined || e.key === key) && !e.rows.some((r) => r.work?.state === "working"))
          void check(e.key, e.ctx, false);
    },
    [check],
  );
  const hide = useCallback(
    (key: string) => setEntries((all) => all.map((e) => (e.key === key ? { ...e, hidden: true } : e))),
    [],
  );

  const setWork = (key: string, row: T, work: NeedRow["work"]) =>
    setEntries((all) =>
      all.map((e) =>
        e.key !== key
          ? e
          : { ...e, rows: e.rows.map((r) => (r.kind === row.kind && r.name === row.name ? { ...r, work } : r)) },
      ),
    );
  // what the installs would update besides, asked once, before the first of them
  const [asked, setAsked] = useState<{ rows: T[]; changes: PlanChanges } | null>(null);
  const open = useRef<(yes: boolean) => void>(undefined);
  const answer = (yes: boolean) => {
    const was = open.current;
    open.current = undefined;
    setAsked(null);
    was?.(yes);
  };
  /** The apps to update before these installs; null: the person said no. */
  const agreed = async (key: string, rows: T[]): Promise<string[] | null> => {
    const { plan } = callsNow.current;
    if (!plan) return [];
    const before = rows.map((r) => r.work);
    for (const r of rows) setWork(key, r, { state: "working", text: "checking what it needs…" });
    const changes = mergedChanges(
      await Promise.all(rows.map((r) => plan(r).then(planChanges, () => planChanges(null)))),
    );
    rows.forEach((r, i) => setWork(key, r, before[i]));
    if (!changes.rows.length) return [];
    answer(false); // one question at a time: an earlier one still open is a no
    const yes = await new Promise<boolean>((done) => {
      open.current = done;
      setAsked({ rows, changes });
    });
    return yes ? changes.apps : null;
  };
  const install = useCallback(
    async (key: string, rows: T[]) => {
      const apps = await agreed(key, rows);
      if (!apps) return false;
      let any = false;
      for (const r of rows) {
        const i = r.install!;
        const before = r.work;
        const what = `installing ${installName(i)} ${i.version}`;
        setWork(key, r, { state: "working", text: `${what}…` });
        let done: string | false | void;
        try {
          done = await callsNow.current.install(r, {
            apps,
            line: (line) => setWork(key, r, { state: "working", text: `${what}: ${line}` }),
            say: (text) => setWork(key, r, { state: "working", text }),
          });
        } catch (e) {
          setWork(key, r, refusedWork(i.package, e instanceof Error ? e.message : String(e)));
          continue;
        }
        if (done === false) {
          setWork(key, r, before);
          continue;
        }
        any = true;
        setWork(key, r, { state: "done", text: done || `installed ${i.version}` });
      }
      if (any) {
        const e = now.current.find((x) => x.key === key);
        const after = callsNow.current.after;
        if (after) after(key, e?.ctx as C);
        else setTimeout(() => recheck(key), 1500);
      }
      return any;
    },
    [recheck],
  ); // eslint-disable-line react-hooks/exhaustive-deps

  let offer: ReactNode = null;
  if (asked) {
    const { rows, changes } = asked;
    const i = rows[0].install!;
    const what = rows.length === 1 ? `${installName(i)} ${i.version}` : `${rows.length} packages`;
    const updates = rows.every((r) => r.install!.update);
    const later = callsNow.current.paperboat && changes.paperboat;
    const self = !later && changes.apps.includes(callsNow.current.app?.id ?? "") ? callsNow.current.app : undefined;
    const needs = rows.length === 1 ? `${what} needs` : "They need";
    const reopens = self && changes.ends;
    offer = createElement(PackageOffer, {
      title: later
        ? "Update Paperboat first"
        : self
          ? `Update ${self.label} first`
          : `${updates ? "Update" : "Install"} ${what}?`,
      question: later
        ? `${what} needs ${later.needs}, which needs Paperboat ${later.version}.`
        : self
          ? `${needs} a newer ${self.label}. ${reopens ? reopenSentence(self.label) : `Close ${self.label}, then update it in the Launcher.`}`
          : `${needs} newer versions of what you have.`,
      lines: reopens ? reopenLines(self.label, { ends: reopens, working: self.working?.() }) : [],
      rows: later || (self && !reopens) ? [] : changes.rows,
      rowsLabel: "What is updated",
      ok: later
        ? callsNow.current.paperboat!.key
        : reopens
          ? "Update and open"
          : self
            ? "Open Launcher"
            : updates
              ? "Update"
              : "Install and update",
      onOk: () => {
        if (!later && (!self || reopens)) return answer(true);
        answer(false);
        if (self) self.open();
        else callsNow.current.paperboat!.run();
      },
      onNo: () => answer(false),
    });
  }

  const notices = entries
    .filter((e) => !e.hidden)
    .map((e) => ({ ...e, rows: needShown(e.rows) }))
    .filter((e) => e.rows.length);
  return { entries, notices, has: (key) => live.current.has(key), ask, put, keep, recheck, install, hide, offer };
}
