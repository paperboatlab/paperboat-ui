import type { Edge, Node } from "@xyflow/react";
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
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
  const restoring = useRef(false);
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
  useEffect(() => {
    const key = keyOf(reset);
    waiting.current = key && states ? (states.take<KeptCanvas<N, E>>(key, "")?.data ?? null) : null;
    past.current = [];
    future.current = [];
    settled.current = null;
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
    if (restoring.current) {
      restoring.current = false;
      settled.current = current.current;
      return;
    }
    const timer = window.setTimeout(() => {
      if (restoring.current) return; // an undo or a redo is on its way: what it leaves is no step
      const kept = waiting.current;
      if (kept && kept.at.key === current.current.key) {
        // the file's canvas, as it was left: its history comes back
        waiting.current = null;
        past.current = kept.past;
        future.current = kept.future;
        settled.current = current.current;
        sync();
        return;
      }
      if (kept && current.current.key !== before.current) {
        // changed while away (on disk): its history, and the change as one more step
        waiting.current = null;
        past.current = [...kept.past, kept.at].slice(-DEPTH);
        future.current = [];
        settled.current = current.current;
        sync();
        return;
      }
      const last = settled.current;
      if (last && last.key !== current.current.key) {
        past.current = [...past.current.slice(-(DEPTH - 1)), last];
        future.current = [];
      }
      settled.current = current.current;
      sync();
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [now.key, reset, sync]); // a new file (a rename too, the same canvas) settles: its kept history is checked

  const step = useCallback(
    (redo: boolean) => {
      if (!on.current) return;
      waiting.current = null; // the history here is the one being walked now
      const restore = (to: Snapshot<N, E>) => {
        restoring.current = true;
        setNodes(to.nodes);
        setEdges(to.edges);
      };
      const here = current.current;
      const pending = settled.current && settled.current.key !== here.key ? settled.current : null;
      if (!redo && pending) {
        // A change that hasn't settled yet: undo it first.
        future.current.push(here);
        restore(pending);
      } else if (redo) {
        const next = future.current.pop();
        if (!next) return;
        past.current.push(here);
        restore(next);
      } else {
        const prev = past.current.pop();
        if (!prev) return;
        future.current.push(here);
        restore(prev);
      }
      sync();
    },
    [setNodes, setEdges, sync],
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
