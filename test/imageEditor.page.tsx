// The page imageEditorBrowser.test.ts opens in Chromium: the image editor in a full dialog over a generated picture
// (3000 × 2000, left half red, right half blue), as Malachite opens it. Save puts its Blob and size on `window.saved`.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Dialog } from "../src/index.ts";
import { ImageEditor } from "../src/media/index.ts";

const W = 3000,
  H = 2000;
const c = document.createElement("canvas");
c.width = W;
c.height = H;
const g = c.getContext("2d")!;
g.fillStyle = "#c33";
g.fillRect(0, 0, W / 2, H);
g.fillStyle = "#33c";
g.fillRect(W / 2, 0, W / 2, H);
const type = new URLSearchParams(location.search).get("type") ?? "image/png";
const src = c.toDataURL("image/png");
document.documentElement.dataset.app = "malachite";
const w = window as unknown as { saved?: { blob: Blob }; cancelled?: boolean };

createRoot(document.getElementById("root")!).render(
  <Dialog full title="Edit picture.png" aside="Save writes over the file." onClose={() => (w.cancelled = true)}>
    <ImageEditor
      src={src}
      type={type}
      name="picture.png"
      onCancel={() => (w.cancelled = true)}
      onSave={(blob) => {
        w.saved = { blob };
      }}
    />
  </Dialog>,
);
