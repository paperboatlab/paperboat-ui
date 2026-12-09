// The page scope.test.ts drives: a Scope over three channels in two units (so two lanes), its settings kept here as
// a Board would keep them. window.settings is the last onSettings, window.live() runs it as a live source,
// window.downloads and window.copied are what its exports gave, window.pixels() hashes what the canvas drew, and an
// error the page throws lands in window.errors (the test opens Chromium with file access, so its message is kept).
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Scope, type ScopeSettings } from "../../src/plot/scope/index.ts";
import type { ScopeChannel } from "../../src/plot/scope/types.ts";

declare global {
  interface Window {
    settings: ScopeSettings;
    live: (on: boolean) => void;
    downloads: { name: string; text?: string }[];
    copied: string[];
    taps: string[];
    pixels: () => string;
    errors: string[];
  }
}
window.errors = [];
window.addEventListener("error", (e) => window.errors.push(`${e.message} ${e.error?.stack ?? ""}`));
window.pixels = () => {
  const c = document.querySelector<HTMLCanvasElement>(".scope canvas")!;
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
  return `${c.width}x${c.height}:${(h >>> 0).toString(16)}`;
};
window.downloads = [];
window.copied = [];
window.taps = [];
const blobs = new Map<string, Blob>();
URL.createObjectURL = (b: Blob) => {
  const url = `blob:test/${blobs.size}`;
  blobs.set(url, b);
  return url;
};
HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
  const entry: { name: string; text?: string } = { name: this.download };
  window.downloads.push(entry);
  void blobs
    .get(this.href)
    ?.text()
    .then((t) => (entry.text = t));
};
Object.defineProperty(navigator, "clipboard", {
  value: { writeText: async (t: string) => void window.copied.push(t) },
});

const t = Array.from({ length: 401 }, (_, i) => i / 40);
const channels: ScopeChannel[] = [
  { id: "u", label: "u", unit: "V", buf: { times: t, values: t.map((s) => Math.sin(2 * s)) } },
  { id: "y", label: "y", unit: "V", buf: { times: t, values: t.map((s) => 0.5 * Math.cos(2 * s)) } },
  { id: "i", label: "i", unit: "A", buf: { times: t, values: t.map((s) => 0.1 * s) } },
];

function Page() {
  const [settings, setSettings] = useState<ScopeSettings>({});
  const [live, setLive] = useState(false);
  window.settings = settings;
  window.live = setLive;
  return (
    <div style={{ width: 900, height: 420, display: "grid" }}>
      <Scope
        name="scope1"
        channels={channels}
        version={1}
        live={live}
        settings={settings}
        onSettings={setSettings}
        taps={[
          { id: "gain.y", label: "gain.y", unit: "V" },
          { id: "sum.y", label: "sum.y" },
        ]}
        onTap={(id) => window.taps.push(id)}
      />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
