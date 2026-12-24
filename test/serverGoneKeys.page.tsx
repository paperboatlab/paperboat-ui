// The page serverGoneKeysBrowser.test.ts opens in Chromium: a Paperboat window (WindowKeys at the bar's end) whose
// server goes (ServerGone), with a key of the page's own over the dialog's scrim, as a toast's Undo is.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key, WindowKeys } from "../src/index.ts";
import { heardServer } from "../src/workspace/server.ts";
import { ServerGone } from "../src/workspace/ServerGone.tsx";

/** What the window's keys asked of the window, and what the page heard. */
const did: string[] = [];
Object.assign(window, {
  did,
  gone: () => {
    heardServer("page", "one");
    heardServer("page", "two");
  },
  paperboatWindow: {
    platform: "linux",
    minimize: () => did.push("minimize"),
    toggleMaximize: () => did.push("maximize"),
    close: () => did.push("close"),
    onMaximized(fn: (m: boolean) => void) {
      fn(false);
      return () => {};
    },
  },
});
addEventListener("keydown", (e) => did.push(`page heard ${e.key}`)); // a shortcut the app wrote itself

function Page() {
  return (
    <div className="win frame" style={{ height: "100vh" }}>
      <header className="bar">
        <span className="wm">Notes</span>
        <span style={{ flex: 1 }} />
        <WindowKeys />
      </header>
      <main className="bay" />
      <div id="over" style={{ position: "fixed", left: 20, bottom: 20, zIndex: "var(--z-toast)" }}>
        <Key onClick={() => did.push("page pressed")}>Undo</Key>
      </div>
      <ServerGone app="Julix" url="page" />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
