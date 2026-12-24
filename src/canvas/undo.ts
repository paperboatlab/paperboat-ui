import type { Edge, Node } from "@xyflow/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DocStates } from "../editor/history.ts";
import { commandKey } from "../commands/keys.ts";
import { dialogOpen } from "../dialogs/modal.ts";
import { usePanelShown } from "../layout/panelShown.ts";

/** A canvas without what React Flow keeps for itself (selection, sizes, dragging). */
type Snapshot<N, E> = { key: string; nodes: N[]; edges: E[] };

const SETTLE_MS = 300; // changes this close together (a drag) are one step
const DEPTH = 200;

/** What a canvas leaves in `DocStates`: its steps and the canvas they lead to. */
type KeptCanvas<N, E> = { past: Snapshot<N, E>[]; future: Snapshot<N, E>[]; at: Snapshot<N, E> };

/** An undo or a redo on its way: the canvas it goes to, and the steps from before it, for when the host refuses it. */
type Asked<N, E> = { to: Snapshot<N, E>; past: Snapshot<N, E>[]; future: Snapshot<N, E>[] };

function strip<N extends Node, E extends Edge>(nodes: N[], edges: E[]): Snapshot<N, E> {
  const n = nodes.map(({ selected: _s, dragging: _d, measured: _m, ...rest }) => rest as N);
  const e = edges.map(({ selected: _s, ...rest }) => rest as E);
  return { key: JSON.stringify([n, e]), nodes: n, edges: e };
}

/**
 * Undo and redo for a canvas: Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y (⌘ on a Mac), except while
 * typing in a field, which keeps its own. A step is the canvas once it settles: adding or
 * removing blocks and wires, moving, editing params, grouping. Selecting is not a step.
 * A host that asks a server may show what `setNodes` got later, in the order it was asked: each Ctrl Z is one step from
 * where the one before it goes, there or not. Such a host may say two things more:
 * - `setNodes` answers a promise: rejected, the undo wasn't made, and its step is where it was.
 * - `turn` gets each step as `go`, and calls it once the edits asked for before it show: Ctrl Z is for the last of them.
 *   `go` answers when `setNodes` is through, refused or not, and does nothing when `reset` has changed meanwhile.
 * `reset` changing (the station loaded another graph) clears the history. While not `enabled`
 * (a run is in progress) the keys and the two steps do nothing.
 * With `states` (the window's `DocStates`) and a path as `reset`, the history is kept by that path when another file
 * shows, and comes back when the file shows again; a canvas changed meanwhile (on disk) comes back with that change as
 * one more step, so Ctrl Z goes back to what was there. A rename or a trash while it shows reaches it (`DocStates`).
 * Returns the same two steps for the Edit menu, and whether each has anything to do.
 */
export function useUndo<N extends Node, E extends Edge>(
  nodes: N[],
  edges: E[],
  setNodes: (to: N[]) => void | Promise<unknown>,
  setEdges: (to: E[]) => void,
  reset: unknown,
  enabled = true,
  states?: DocStates,
  turn?: (go: () => Promise<void>) => void,
): { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean } {
  const past = useRef<Snapshot<N, E>[]>([]);
  const future = useRef<Snapshot<N, E>[]>([]);
  const settled = useRef<Snapshot<N, E> | null>(null);
  // where undo and redo are on their way to, in order: a host that asks a server shows it later
  const asked = useRef<Asked<N, E>[]>([]);
  const on = useRef(enabled);
  on.current = enabled;
  const shown = useRef(true); // false in a panel's content that is off: Ctrl Z is not this canvas's then
  shown.current = usePanelShown();
  const now = strip(nodes, edges);
  const current = useRef(now);
  current.current = now;
  const [depth, setDepth] = useState({ past: 0, future: 0 });
  const sync = useCallback(() => {
    const next = { past: past.current.length, future: future.current.length };
    setDepth((d) => (d.past === next.past && d.future === next.future ? d : next));
  }, []);

  // a kept history waiting for its file's canvas to arrive (loaded after `reset` changes)
  const waiting = useRef<KeptCanvas<N, E> | null>(null);
  // the canvas of the file before (still showing until this one's loads): not yet this file's
  const before = useRef<string | null>(null);
  // the canvas drawn last: as `reset` changes, `current` may be the next file's already
  const drawn = useRef<string | null>(null);
  // what the file before has just left, which a rename takes again under its new path
  const left = useRef<KeptCanvas<N, E> | null>(null);
  const keyOf = (r: unknown) => (typeof r === "string" ? `${r}#canvas` : null);
  /** The kept history comes back once its file's canvas shows. False with none, or while the file before still shows. */
  const back = useCallback(() => {
    const kept = waiting.current;
    const { key } = current.current;
    const same = kept?.at.key === key;
    if (!kept || (!same && key === before.current)) return false;
    waiting.current = null;
    // changed while away (on disk): the change is one more step
    past.current = same ? kept.past : [...kept.past, kept.at].slice(-DEPTH);
    future.current = same ? kept.future : [];
    settled.current = current.current;
    return true;
  }, []);
  /** What has changed since the last step is a step now. */
  const settle = useCallback(() => {
    const last = settled.current;
    if (last && last.key !== current.current.key) {
      past.current = [...past.current.slice(-(DEPTH - 1)), last];
      future.current = [];
    }
    settled.current = current.current;
  }, []);
  // before the browser hands over a key that waited while it drew: Ctrl Z then would put the file before into this one
  useLayoutEffect(() => {
    const key = keyOf(reset);
    waiting.current = key && states ? (states.take<KeptCanvas<N, E>>(key, "")?.data ?? null) : null;
    // a rename: the canvas that shows is this file's, with a change not yet settled too
    before.current = waiting.current && waiting.current === left.current ? null : drawn.current;
    past.current = [];
    future.current = [];
    settled.current = null;
    asked.current = [];
    sync();
    // live in the store while it shows: a rename moves it, a trash means it keeps nothing
    const detach =
      key && states
        ? states.attach(key, () => {
            const at = settled.current; // there is one as soon as there are steps
            if (!at || !(past.current.length || future.current.length)) return undefined;
            left.current = { past: past.current, future: future.current, at };
            return { text: at.key, data: left.current };
          })
        : undefined;
    return () => {
      left.current = null;
      detach?.();
    };
  }, [reset, sync, states]);

  // after the one above, which needs the canvas drawn before this one
  useLayoutEffect(() => {
    drawn.current = now.key;
  }, [now.key]);

  // as it is drawn too: a step asked for right after must not find an edit's canvas taken for its own
  useLayoutEffect(() => {
    if (asked.current.length) {
      // one of them is here: this very canvas, or the next one with something of the host's in it
      const at = asked.current.findIndex((one) => one.to.key === current.current.key);
      asked.current.splice(0, Math.max(at, 0) + 1);
      settled.current = current.current;
      return;
    }
    const timer = window.setTimeout(() => {
      if (asked.current.length) return; // an undo or a redo is on its way: what it leaves is no step
      if (!back()) settle();
      sync();
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [now.key, reset, sync, back, settle]); // a new file (a rename too, the same canvas) settles: its kept history is checked

  /** One step from where the last one goes. Answers when the host is through with it. */
  const go = useCallback(
    async (redo: boolean) => {
      if (!on.current) return;
      if (waiting.current && !back()) return; // the canvas is another file's yet
      const list = asked.current;
      if (!list.length) settle();
      const [was, will] = [past.current, future.current];
      const [from, onto] = redo ? [will, was] : [was, will];
      const to = from.at(-1);
      if (!to) return sync();
      const one: Asked<N, E> = { to, past: [...was], future: [...will] };
      onto.push(list.at(-1)?.to ?? current.current);
      from.pop();
      list.push(one);
      sync();
      try {
        const made = setNodes(to.nodes);
        setEdges(to.edges);
        await made;
      } catch {
        const i = list.indexOf(one);
        if (i < 0) return; // its canvas came all the same
        list.splice(i, 1);
        const after = list[i]; // the one asked for after it: refused too, it goes back to before this one
        if (after) return void Object.assign(after, { past: one.past, future: one.future });
        // the same lists: they may be another file's kept ones by now
        was.splice(0, was.length, ...one.past);
        will.splice(0, will.length, ...one.future);
        sync();
      }
    },
    [setNodes, setEdges, sync, back, settle],
  );

  const step = useCallback(
    (redo: boolean) => {
      if (!on.current) return;
      const of = asked.current; // a history of its own has another
      if (turn) turn(async () => (of === asked.current ? go(redo) : undefined));
      else void go(redo);
    },
    [go, turn],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!shown.current || !commandKey(e) || dialogOpen()) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable))
        return;
      const key = e.key.toLowerCase();
      const redo = (key === "z" && e.shiftKey) || key === "y";
      if (key !== "z" && !redo) return;
      e.preventDefault();
      step(redo);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  return { undo: () => step(false), redo: () => step(true), canUndo: depth.past > 0, canRedo: depth.future > 0 };
}
