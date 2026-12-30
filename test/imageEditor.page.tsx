// The page imageEditorBrowser.test.ts opens in Chromium: the image editor in a full dialog over a generated picture
// (3000 × 2000, left half red, right half blue), as Malachite opens it. Save puts its Blob and size on `window.saved`;
// `?fail` has it fail instead, with the app's toast; `?reject` has `onSave` reject once `window.refuse()` is called.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Dialog, Toasts, useToasts } from "../src/index.ts";
import { ImageEditor } from "../src/media/index.ts";

// ?scene: a smaller picture that looks like one (sky, sun, hills), for the pull request's pictures
const scene = new URLSearchParams(location.search).has("scene");
const W = scene ? 1600 : 3000,
  H = scene ? 1000 : 2000;
const c = document.createElement("canvas");
c.width = W;
c.height = H;
const g = c.getContext("2d")!;
if (scene) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#5a8fc7");
  sky.addColorStop(1, "#f2c9a0");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#fff4c2";
  g.beginPath();
  g.arc(W * 0.72, H * 0.3, 90, 0, 7);
  g.fill();
  for (const [y, col] of [
    [0.62, "#6b7f8e"],
    [0.74, "#4d6a55"],
    [0.88, "#33493a"],
  ] as const) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 40) g.lineTo(x, H * y + Math.sin(x / 170 + y * 9) * 55);
    g.lineTo(W, H);
    g.fill();
  }
} else {
  g.fillStyle = "#c33";
  g.fillRect(0, 0, W / 2, H);
  g.fillStyle = "#33c";
  g.fillRect(W / 2, 0, W / 2, H);
}
const type = new URLSearchParams(location.search).get("type") ?? "image/png";
const src = c.toDataURL("image/png");
document.documentElement.dataset.app = "malachite";
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";
// ?shot: in the screenshot window's dialog (not full), which holds the tool strip to its narrowest
const shot = new URLSearchParams(location.search).has("shot");
const w = window as unknown as {
  saved?: { blob: Blob };
  cancelled?: boolean;
  changes: boolean[];
  save?: () => Promise<void>;
  refuse?: () => void;
};
w.changes = [];

const fails = new URLSearchParams(location.search).has("fail"),
  rejects = new URLSearchParams(location.search).has("reject");

function App() {
  const { toasts, show, dismiss } = useToasts();
  return (
    <>
      <Dialog
        type="workbench"
        className={shot ? "shot-window" : ""}
        title="Edit picture.png"
        aside="Save writes over the file."
        onClose={() => (w.cancelled = true)}
      >
        <ImageEditor
          src={src}
          type={type}
          name="picture.png"
          onCancel={() => (w.cancelled = true)}
          onChanged={(changed, save) => {
            w.changes.push(changed);
            w.save = save;
          }}
          onSave={(blob) => {
            if (rejects) return new Promise<void>((_, no) => (w.refuse = () => no(new Error("the disk is full"))));
            if (fails) show({ title: "Couldn't save picture.png", detail: "the disk is full", state: "failed" });
            else w.saved = { blob };
          }}
        />
      </Dialog>
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
