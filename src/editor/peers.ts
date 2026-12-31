// Others in a live CodeMirror view: their carets, selections, pointers and names (Julix's client/peers.ts, moved here for
// every app with a live text). The layer is over the editor and never enters the text; what it sends and reads is
// peersModel.ts, its look peers.css.
import { EditorSelection } from "@codemirror/state";
import { type EditorView, RectangleMarker, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import type { PresenceChannel } from "@paperboatlab/collab/session";
import type { TextPresence, TextPresenceEvent } from "@paperboatlab/collab/presence";
import { personColor } from "../people/personModel.ts";
import { type TextPointer, textPointers } from "../people/textPointers.ts";
import { incoming, outgoing, type PeerSession, type Person, through } from "./peersModel.ts";

export type { PeerSession, Person };

type Peer = Person & { value: TextPresence; seen: number; moved: number };

/** Whether they have text marked, not just a caret in it. */
const marking = ({ value: { selection } }: Peer) => !!selection && selection.anchor !== selection.head;

/** The layer for one view of `session`'s text, over `channel`; `people` hears who is in the file when that changes. */
export function peerLayer(session: PeerSession, channel: PresenceChannel, people: (p: Person[]) => void) {
  return ViewPlugin.define((view) => {
    const peers = new Map<string, Peer>();
    const layer = document.createElement("div");
    layer.className = "pb-text-peer-layer";
    layer.setAttribute("aria-hidden", "true");
    view.dom.append(layer);
    const renderPointers = textPointers(layer, view.contentDOM, {
      viewport: view.scrollDOM,
      gutter: () => view.scrollDOM.querySelector(".cm-gutters-before")?.getBoundingClientRect().right ?? 0,
    });
    let pointer: TextPresence["pointer"] = null;
    /** Whose caret this window's pointer is on: their name shows again. */
    let under = new Set<string>();
    let timer: number | undefined,
      disposed = false,
      sent = false;
    function publish() {
      timer = undefined;
      if (disposed) return;
      const { anchor, head } = view.state.selection.main;
      const selection = view.hasFocus ? { anchor, head } : null;
      if (!sent && !pointer && !selection) return;
      const data = outgoing(session, { pointer, selection });
      if (data && channel.publish(data)) sent = !!(pointer || selection);
    }
    function schedule() {
      if (timer === undefined) timer = window.setTimeout(publish, 45);
    }
    function point(e?: PointerEvent) {
      const on = new Set<string>();
      for (const el of e ? layer.querySelectorAll<HTMLElement>(".pb-text-peer-caret") : []) {
        const r = el.getBoundingClientRect();
        if (e!.clientX > r.left - 6 && e!.clientX < r.right + 6 && e!.clientY > r.top && e!.clientY < r.bottom)
          on.add(el.dataset.by!);
      }
      if (on.size === under.size && [...on].every((by) => under.has(by))) return;
      under = on;
      draw();
    }
    function move(e: PointerEvent) {
      point(e);
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
      pointer = pos === null ? null : { pos };
      schedule();
    }
    function leave() {
      point();
      pointer = null;
      schedule();
    }
    view.contentDOM.addEventListener("pointermove", move);
    view.contentDOM.addEventListener("pointerleave", leave);
    function draw() {
      if (disposed) return;
      view.requestMeasure({
        key: layer,
        read: measure,
        write: ({ elements, pointers, left, top, width, height }) => {
          if (disposed) return;
          Object.assign(layer.style, {
            left: `${left}px`,
            top: `${top}px`,
            width: `${width}px`,
            height: `${height}px`,
          });
          layer.replaceChildren(...elements);
          renderPointers(pointers);
        },
      });
    }
    // CodeMirror supplies rectangles in this window's document coordinates,
    // including wrapped and bidirectional ranges. The overlay never enters the text.
    function measure(v: EditorView) {
      const rect = v.scrollDOM.getBoundingClientRect(),
        editor = v.dom.getBoundingClientRect();
      const elements: HTMLElement[] = [];
      const pointers: TextPointer[] = [];
      function mark(peer: Peer, kind: string, range: ReturnType<typeof EditorSelection.range>) {
        for (const box of RectangleMarker.forRange(v, `pb-text-peer-${kind}`, range)) {
          const el = box.draw();
          el.dataset.name = peer.name;
          if (kind === "caret") {
            el.dataset.by = peer.by;
            // peers.css: the name goes a while after their caret last moved, however often the layer is drawn again
            el.style.setProperty("--pb-still", `${Date.now() - peer.moved}ms`);
            if (under.has(peer.by)) el.classList.add("pointed");
            // and while they have text marked, it stays: it is the mark's one name
            if (marking(peer)) el.classList.add("marking");
          }
          el.style.color = personColor(peer.color);
          el.style.left = `${box.left - v.scrollDOM.scrollLeft}px`;
          el.style.top = `${box.top - v.scrollDOM.scrollTop}px`;
          elements.push(el);
        }
      }
      for (const peer of peers.values()) {
        const { selection, pointer } = peer.value;
        if (selection) {
          const { anchor, head } = selection;
          if (marking(peer)) mark(peer, "selection", EditorSelection.range(anchor, head));
          mark(peer, "caret", EditorSelection.cursor(head));
        }
        if (pointer) {
          const edge = v.coordsAtPos(pointer.pos);
          if (edge) {
            // text they have marked has their name at its caret alone: the pointer may be at its other end
            const color = personColor(peer.color);
            pointers.push({ id: peer.by, name: peer.name, quiet: marking(peer), color, pos: pointer.pos, edge });
          }
        }
      }
      return {
        elements,
        pointers,
        left: rect.left - editor.left,
        top: rect.top - editor.top,
        width: v.scrollDOM.clientWidth,
        height: v.scrollDOM.clientHeight,
      };
    }
    function changed() {
      people([...peers.values()]);
      draw();
    }
    const off = channel.listenPresence((frame) => {
      if (!frame) {
        peers.clear();
        changed();
        schedule();
        return;
      }
      const event = frame as TextPresenceEvent;
      if (event.path !== session.path) return;
      if (event.value === null) {
        if (peers.delete(event.by)) changed();
        return;
      }
      const value = incoming(session, event);
      if (!value) return;
      const old = peers.get(event.by);
      const moved = old && old.value.selection?.head === value.selection?.head ? old.moved : Date.now();
      peers.set(event.by, { name: event.name, color: event.color, by: event.by, value, seen: Date.now(), moved });
      if (!old || old.name !== event.name || old.color !== event.color) changed();
      else draw();
    });
    const heartbeat = window.setInterval(() => {
      let expired = false;
      for (const [id, p] of peers)
        if (Date.now() - p.seen >= 6000) {
          peers.delete(id);
          expired = true;
        }
      if (expired) changed();
      schedule();
    }, 1500);
    view.scrollDOM.addEventListener("scroll", draw);
    const unsubscribe = session.subscribe(schedule);
    return {
      update(u: ViewUpdate) {
        if (u.docChanged) {
          for (const p of peers.values()) p.value = through(p.value, u.changes);
          if (pointer) pointer = { pos: u.changes.mapPos(pointer.pos, 1) };
        }
        if (u.docChanged || u.geometryChanged || u.viewportChanged) draw();
        if (u.docChanged || u.selectionSet || u.focusChanged) schedule();
      },
      destroy() {
        disposed = true;
        off();
        unsubscribe();
        clearTimeout(timer);
        clearInterval(heartbeat);
        view.contentDOM.removeEventListener("pointermove", move);
        view.contentDOM.removeEventListener("pointerleave", leave);
        view.scrollDOM.removeEventListener("scroll", draw);
        renderPointers([]);
        layer.remove();
        const base = session.presenceBase;
        if (base && sent) channel.publish({ ...base, pointer: null, selection: null });
      },
    };
  });
}
