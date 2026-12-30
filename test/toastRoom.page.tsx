// The page toastRoomBrowser.test.ts opens in Chromium: the kit's toasts with what floats over the page, one of each kind
// (`?what=`): a question, a dialog with rows (Trash's keys), the picture editor, the "stopped" card, the file preview, the
// hub's files, the Console, a floating window as it first opens at the window's foot. `window.show` shows a toast.
// `?theme=dark`, `?scale=1.25`.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { ConsoleWindow, Dialog, FloatingWindow, Key, Toasts, useScale, useTheme, useToasts } from "../src/index.ts";
import { DEFAULT_EDITOR_SETTINGS } from "../src/editor/index.ts";
import { ImageEditor } from "../src/media/index.ts";
import { FilePreview } from "../src/preview/FilePreview.tsx";
import { HubFiles } from "../src/workspace/HubFiles.tsx";
import { heardServer } from "../src/workspace/server.ts";
import { ServerGone } from "../src/workspace/ServerGone.tsx";

const q = new URLSearchParams(location.search);
const what = q.get("what") ?? "question";
const w = window as unknown as { show: ReturnType<typeof useToasts>["show"]; stop: () => void; ran: string[] };
w.ran = []; // a toast's key pressed
w.stop = () => {
  heardServer("page", "one");
  heardServer("page", "two");
};

const c = document.createElement("canvas");
Object.assign(c, { width: 640, height: 400 });
const g = c.getContext("2d")!;
g.fillStyle = "#5a8fc7";
g.fillRect(0, 0, 640, 400);
g.fillStyle = "#4d6a55";
g.fillRect(0, 280, 640, 120);

const FILES = Array.from({ length: 20 }, (_, i) => ({
  path: `run-${i + 1}.pbr`,
  name: `run-${i + 1}.pbr`,
  kind: "file" as const,
  depth: 0,
}));
const NOTE = `# The balance flow\n\n${"The flow that holds the pendulum up. ".repeat(60)}`;

function Floating() {
  const [open, setOpen] = useState(what !== "opens");
  const box = useRef<HTMLElement>(null);
  const close = () => setOpen(false);
  const keys = (
    <>
      <Key onClick={close}>Cancel</Key>
      <Key kind="primary">Save</Key>
    </>
  );
  if (!open) return <Key onClick={() => setOpen(true)}>Open</Key>;
  if (what === "rows")
    return (
      <Dialog type="finder" title="Trash" onClose={close} actions={keys}>
        <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "0 16px" }}>
          {FILES.map((f) => (
            <p key={f.path} style={{ display: "flex", justifyContent: "space-between" }}>
              {f.path} <Key size="sm">Restore</Key>
            </p>
          ))}
        </div>
      </Dialog>
    );
  if (what === "picture")
    return (
      <Dialog type="workbench" title="Edit pendulum.png" aside="Save writes over the file." onClose={close}>
        <ImageEditor src={c.toDataURL()} type="image/png" name="pendulum.png" onCancel={close} onSave={() => {}} />
      </Dialog>
    );
  if (what === "stopped") return <ServerGone app="Julix" url="page" />;
  if (what === "preview")
    return (
      <FilePreview
        file={{
          path: "notes/balance.md",
          app: { name: "malachite", label: "Malachite", opens: ["md"], installed: {} },
        }}
        read={async () => new Response(NOTE)}
        editor={DEFAULT_EDITOR_SETTINGS}
        onOpenIn={() => {}}
        onClose={close}
        boxRef={box}
      />
    );
  if (what === "files")
    return <HubFiles open name="Furuta Lab" load={async () => FILES} onOpen={() => {}} onClose={close} />;
  if (what === "float")
    return (
      <>
        <div id="room" style={{ position: "fixed", inset: "56px 14px 14px", visibility: "hidden" }} />
        <FloatingWindow
          name="test.float"
          opensIn={() => document.getElementById("room")}
          title="Tune"
          onClose={close}
          actions={keys}
        >
          {FILES.map((f) => (
            <p key={f.path}>{f.path}</p>
          ))}
        </FloatingWindow>
      </>
    );
  if (what === "console")
    return <ConsoleWindow logs={FILES.map((f) => ({ level: "info", text: `Saved ${f.path}` }))} onClose={close} />;
  return (
    <Dialog type="question" title="Replace balance.pbr?" onClose={close} actions={keys}>
      <p>There is a file with this name in runs/. Its results are lost.</p>
    </Dialog>
  );
}

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  useScale((Number(q.get("scale")) || 1) as 1);
  const { toasts, show, dismiss } = useToasts();
  w.show = show;
  return (
    <div className="frame win" style={{ position: "fixed", inset: 0, display: "grid", padding: "44px 14px 14px" }}>
      <main className="bay" style={{ position: "relative" }}>
        <Floating />
      </main>
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
