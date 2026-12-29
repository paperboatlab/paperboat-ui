// The page penBrowser.test.ts opens in Chromium: the annotate editor over a screenshot-like frame (a 900 × 560 "window" with
// a side panel, its one part), in the theme and app the query gives (?theme=dark), saved the way Screenshot.tsx saves and copies it: the
// marks drawn by the kit over the frame, as a PNG (`window.save()` leaves it on `window.out`, a canvas). The page keeps the
// marks, with undo, on `window.marks`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Dialog } from "../src/index.ts";
import { AnnotateEditor, drawnFor } from "../src/annotate/AnnotateEditor.tsx";
import { rasterize, type ShotFrame } from "../src/annotate/capture.ts";
import { commit, history, undo, type History } from "../src/annotate/editor.ts";
import type { Mark } from "../src/annotate/scene.ts";
import { colorOf } from "../src/controls/colorOf.ts";

const q = new URLSearchParams(location.search);
const theme = q.get("theme") === "dark" ? "dark" : "light";
const app = "julix";
document.documentElement.dataset.app = app;
document.documentElement.dataset.theme = theme;
const size: [number, number] = [900, 560];

// the "window": a title bar, a side panel with a file list, a card with lines of code and a plot, in colours that are none
// of the pen's. The card (300–700 × 120–380) is one colour: the pixels beside a stroke through it are known
const c = document.createElement("canvas");
[c.width, c.height] = size;
const g = c.getContext("2d")!;
g.fillStyle = "#2f6f73";
g.fillRect(0, 0, 900, 560);
g.fillStyle = "#264f52";
g.fillRect(0, 0, 900, 36);
g.fillStyle = "#7a5aa6";
g.fillRect(0, 36, 220, 524);
g.fillStyle = "#ffffff55";
for (let i = 0; i < 9; i++) g.fillRect(24, 70 + i * 34, 100 + ((i * 37) % 70), 10);
g.fillStyle = "#c9b458";
g.fillRect(300, 120, 400, 260);
g.fillStyle = "#1c3e40";
g.fillRect(250, 420, 600, 110);
g.strokeStyle = "#e8e2c0";
g.lineWidth = 3;
g.beginPath();
for (let x = 270; x <= 830; x += 10) g.lineTo(x, 480 + Math.sin(x / 40) * 30);
g.stroke();
const frame: ShotFrame = {
  theme,
  image: c.toDataURL("image/png"),
  boxes: {},
  parts: [{ anchor: { label: "Files" }, rect: [0, 36, 220, 524], tag: "section" }],
};

const w = window as unknown as {
  marks: Mark[];
  steps: number;
  out?: HTMLCanvasElement;
  save: () => Promise<void>;
  read: (css: string) => string;
};
w.marks = [];
w.read = (css) => {
  const scope = document.createElement("div");
  scope.className = `pb-marks theme-${theme}`;
  scope.dataset.app = app;
  document.body.append(scope);
  const hex = colorOf(css, scope);
  scope.remove();
  return hex;
};
w.save = async () => {
  const drawn = drawnFor(w.marks, frame, app, size).flatMap((d) => (d ? [d] : []));
  const blob = await rasterize(size, drawn, frame.image, { app, theme });
  const bmp = await createImageBitmap(blob);
  const out = document.createElement("canvas");
  out.width = bmp.width;
  out.height = bmp.height;
  out.getContext("2d")!.drawImage(bmp, 0, 0);
  w.out = out;
};

function Page() {
  const [h, setH] = useState<History<Mark[]>>(() => history<Mark[]>([]));
  w.marks = h.now;
  w.steps = h.past.length;
  return (
    <Dialog type="workbench" title="Annotate" aside="a screenshot" onClose={() => {}}>
      <AnnotateEditor
        app={app}
        size={size}
        frame={frame}
        marks={h.now}
        onChange={(m) => setH((x) => commit(x, m))}
        onUndo={() => setH(undo)}
        canUndo={h.past.length > 0}
      />
    </Dialog>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
