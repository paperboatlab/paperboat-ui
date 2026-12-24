// The page severalCursors.test.ts opens in Chromium: the editor with each mode's keys, as an app with a shared file has
// it (the app's own keys, and others' places drawn over the text). `window.views[id]` is each editor's CodeMirror view;
// `window.peer(id, anchor, head)` is another window in that file.
import { createRoot } from "react-dom/client";
import type { EditorView } from "@codemirror/view";
import type { PresenceChannel } from "@paperboatlab/collab/session";
import "../../src/tokens.css";
import "../../src/ui.css";
import { DEFAULT_EDITOR_SETTINGS, Editor, languageFor } from "../../src/editor/index.ts";
import { peerLayer, type PeerSession } from "../../src/editor/peers.ts";

export const TEXT = "alpha = 1\nbeta = alpha + 1\ngamma = alpha * 2\nalpha";

const ids = ["standard", "vim", "helix"] as const;
type Listener = (frame?: Record<string, unknown>) => void;
const listeners = new Map<string, Set<Listener>>(ids.map((id) => [id, new Set()]));
const base = { path: "a.txt", session: "s", epoch: 0, version: 1 };

const w = window as unknown as {
  views: Record<string, EditorView | null>;
  peer: (id: string, anchor: number, head: number) => void;
};
w.views = {};
w.peer = (id, anchor, head) => {
  const value = { pointer: null, selection: { anchor, head } };
  for (const f of listeners.get(id)!) f({ type: "live-presence", ...base, value, by: "other", name: "Rae", color: 1 });
};

const layer = (id: string) => {
  const session: PeerSession = {
    path: base.path,
    presenceBase: base,
    presenceSubmission: undefined,
    pendingChanges: [],
    get confirmedLength() {
      return w.views[id]?.state.doc.length ?? TEXT.length;
    },
    subscribe: () => () => {},
  };
  const channel: PresenceChannel = {
    listenPresence(f) {
      listeners.get(id)!.add(f);
      return () => void listeners.get(id)!.delete(f);
    },
    publish: () => true,
  };
  return peerLayer(session, channel, () => {});
};
const extras = Object.fromEntries(ids.map((id) => [id, layer(id)]));

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "grid", gap: 8, padding: 8, width: 520 }}>
    {ids.map((id) => (
      <div key={id} id={id} style={{ height: 170, border: "1px solid var(--line)" }}>
        <Editor
          ariaLabel={id}
          language={languageFor("a.txt")}
          settings={{ ...DEFAULT_EDITOR_SETTINGS, keymap: id }}
          appTheme="light"
          value={TEXT}
          keys={[{ key: "Mod-s", run: () => true }]}
          extra={extras[id]}
          onView={(v) => {
            w.views[id] = v;
          }}
        />
      </div>
    ))}
  </div>,
);
