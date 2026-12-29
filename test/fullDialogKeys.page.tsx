// The page fullDialogKeysBrowser.test.ts opens in Chromium: a Paperboat window (WindowKeys over the bar's end) with a
// workbench over it, as the image editor opens over a note.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Dialog, Key, WindowKeys } from "../src/index.ts";

(window as unknown as { paperboatWindow: unknown }).paperboatWindow = {
  platform: "linux",
  minimize() {},
  toggleMaximize() {},
  close() {},
  setZoom() {},
  onMaximized(fn: (m: boolean) => void) {
    fn(false);
    return () => {};
  },
};

function Page() {
  return (
    <div className="win frame" style={{ height: "100vh" }}>
      <header className="bar">
        <span className="wm">Notes</span>
        <span style={{ flex: 1 }} />
        <WindowKeys />
      </header>
      <main className="bay" style={{ margin: "0 var(--gutter) var(--gutter)" }} />
      <Dialog
        type="workbench"
        title="Edit phase.png"
        aside="Save writes over the file; the original goes to the trash."
        onClose={() => {}}
        actions={
          <>
            <Key>Reset</Key>
            <Key>Cancel</Key>
            <Key kind="primary">Save</Key>
          </>
        }
      >
        <div className="editor" />
      </Dialog>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
