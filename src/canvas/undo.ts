import type { Edge, Node } from "@xyflow/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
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
 * where the one before it goes, there or not.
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
  setNodes: Dispatch<SetStateAction<N[]>>,
  setEdges: Dispatch<SetStateAction<E[]>>,
  reset: unknown,
  enabled = true,
  states?: DocStates,
): { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean } {
  const past = useRef<Snapshot<N, E>[]>([]);
  const future = useRef<Snapshot<N, E>[]>([]);
  const settled = useRef<Snapshot<N, E> | null>(null);
  // where undo and redo are on their way to, in order: a host that asks a server shows it later
  const asked = useRef<Snapshot<N, E>[]>([]);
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
  // before the browser hands over a key that waited while it drew: Ctrl Z then would put the file before into this one
  useLayoutEffect(() => {
    const key = keyOf(reset);
    waiting.current = key && states ? (states.take<KeptCanvas<N, E>>(key, "")?.data ?? null) : null;
    past.current = [];
    future.current = [];
    settled.current = null;
    asked.current = [];
    sync();
    // live in the store while it shows: a rename moves it, a trash means it keeps nothing
    const detach =
      key && states
        ? states.attach(key, () => {
            const at = settled.current ?? current.current;
            return past.current.length || future.current.length
              ? { text: at.key, data: { past: past.current, future: future.current, at } satisfies KeptCanvas<N, E> }
              : undefined;
          })
        : undefined;
    return () => {
      before.current = (settled.current ?? current.current).key;
      detach?.();
    };
  }, [reset, sync, states]);

  useEffect(() => {
    if (asked.current.length) {
      // one of them is here: this very canvas, or the next one with something of the host's in it
      const at = asked.current.findIndex((one) => one.key === current.current.key);
      asked.current = asked.current.slice(Math.max(at, 0) + 1);
      settled.current = current.current;
      return;
    }
    const timer = window.setTimeout(() => {
      if (asked.current.length) return; // an undo or a redo is on its way: what it leaves is no step
      if (back()) return sync();
      const last = settled.current;
      if (last && last.key !== current.current.key) {
        past.current = [...past.current.slice(-(DEPTH - 1)), last];
        future.current = [];
      }
      settled.current = current.current;
      sync();
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [now.key, reset, sync, back]); // a new file (a rename too, the same canvas) settles: its kept history is checked

  const step = useCallback(
    (redo: boolean) => {
      if (!on.current) return;
      if (waiting.current && !back()) return; // the canvas is another file's yet
      const restore = (to: Snapshot<N, E>) => {
        asked.current.push(to);
        setNodes(to.nodes);
        setEdges(to.edges);
      };
      const next = asked.current.at(-1);
      const here = next ?? current.current;
      const pending = !next && settled.current && settled.current.key !== here.key ? settled.current : null;
      if (!redo && pending) {
        // A change that hasn't settled yet: undo it first.
        future.current.push(here);
        restore(pending);
      } else if (redo) {
        const then = future.current.pop();
        if (!then) return;
        past.current.push(here);
        restore(then);
      } else {
        const prev = past.current.pop();
        if (!prev) return;
        future.current.push(here);
        restore(prev);
      }
      sync();
    },
    [setNodes, setEdges, sync, back],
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
