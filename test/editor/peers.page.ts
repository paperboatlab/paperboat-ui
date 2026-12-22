// The page peersBrowser.test.ts opens: two editors on one long text, each with the peer layer, and a stand-in for the
// host's relay between them. `a` wraps and is narrow, `b` is wide, so the same place is drawn differently. `?theme=dark`.
import { history } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import type { PresenceChannel } from "@paperboatlab/collab/session";
import "../../src/tokens.css";
import "../../src/ui.css";
import { peerLayer, type PeerSession, type Person } from "../../src/editor/peers.ts";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";

const line = `# ${"abcd ".repeat(45)}`;
const text = Array.from({ length: 90 }, (_, i) => (i === 10 ? line : `# line ${i}`)).join("\n");
const names = ["Rae", "Sam"];
const listeners = [
  new Set<(frame?: Record<string, unknown>) => void>(),
  new Set<(frame?: Record<string, unknown>) => void>(),
];
const relay = { quiet: false };
const people: Person[][] = [[], []];

function channel(i: number): PresenceChannel {
  return {
    listenPresence(f) {
      listeners[i].add(f);
      return () => void listeners[i].delete(f);
    },
    publish(data) {
      if (relay.quiet) return true;
      const { path, session, epoch, version, pointer, selection } = data;
      const value = pointer || selection ? { pointer, selection } : null;
      const frame = { type: "live-presence", path, session, epoch, version, value, by: `w${i}`, name: names[i] };
      queueMicrotask(() => {
        for (const f of listeners[1 - i]) f({ ...frame, color: i + 1 });
      });
      return true;
    },
  };
}

const views = [600, 1100].map((width, i) => {
  const parent = document.body.appendChild(document.createElement("div"));
  parent.id = i ? "b" : "a";
  parent.style.cssText = `width:${width}px`;
  let view: EditorView | undefined;
  const session: PeerSession = {
    path: "a.jl",
    presenceBase: { path: "a.jl", session: "s", epoch: 0, version: 1 },
    presenceSubmission: undefined,
    pendingChanges: [],
    get confirmedLength() {
      return view?.state.doc.length ?? text.length;
    },
    subscribe: () => () => {},
  };
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [
        history(),
        lineNumbers(),
        i ? [] : EditorView.lineWrapping,
        EditorView.theme({ "&": { height: "220px" }, ".cm-scroller": { fontFamily: "monospace" } }),
        peerLayer(session, channel(i), (p) => {
          people[i] = p;
        }),
      ],
    }),
  });
  return view;
});

/** Where `pos` of the long line is in view `i`, and where the line starts in its text. */
const start = views[0].state.doc.line(11).from;
Object.assign(window, {
  relay,
  people,
  views,
  at: (i: number, pos: number) => views[i].coordsAtPos(start + pos),
  /** A lost connection, as the socket says it. */
  drop: (i: number) => {
    for (const f of listeners[i]) f(undefined);
  },
  scroll: (i: number, top: number) => {
    views[i].scrollDOM.scrollTop = top;
  },
  start,
});
