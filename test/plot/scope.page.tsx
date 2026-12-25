// The page scope.test.ts drives: a Scope over three channels in two units (so two lanes), its settings kept here as
// a Board would keep them. window.settings is the last onSettings, window.live() runs it as a live source,
// window.downloads, window.copied and window.pictures are what its exports gave (window.copying: Copy picture's write,
// to wait on), window.saved each Save results…'s range, window.pixels() hashes what the canvas drew, and an
// error the page throws lands in window.errors (the test opens Chromium with file access, so its message is kept).
// window.run(end, f) hands the Scope another run in one go, as a host that loads a saved one; with `fresh`, to a new one.
// `?panel`: the Scope in a low panel at the window's foot that hides what is past its edge (scopeMenusBrowser.test.ts).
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
    run: (end: number, f: number, fresh?: boolean) => void;
    downloads: { name: string; text?: string }[];
    copied: string[];
    pictures: number;
    copying?: Promise<void>;
    saved: ([number, number] | null)[];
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
window.pictures = 0;
window.saved = [];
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
  value: {
    writeText: async (t: string) => void window.copied.push(t),
    write: (items: ClipboardItem[]) =>
      (window.copying = items[0].getType("image/png").then(() => void window.pictures++)),
  },
});

const t = Array.from({ length: 401 }, (_, i) => i / 40);
const channels: ScopeChannel[] = [
  { id: "u", label: "u", unit: "V", buf: { times: t, values: t.map((s) => Math.sin(2 * s)) } },
  { id: "y", label: "y", unit: "V", buf: { times: t, values: t.map((s) => 0.5 * Math.cos(2 * s)) } },
  { id: "i", label: "i", unit: "A", buf: { times: t, values: t.map((s) => 0.1 * s) } },
];

/** The three channels over `end` seconds, their waves at `f` rad/s: every run within the same values. */
const wave = (end: number, f: number): ScopeChannel[] => {
  const at = Array.from({ length: end * 40 + 1 }, (_, i) => i / 40);
  const of = (k: number) => ({
    times: at,
    values: at.map(
      k === 2 ? (s) => (1 - Math.cos((f * s) / 4)) / 2 : (s) => (k ? 0.5 * Math.cos(f * s) : Math.sin(f * s)),
    ),
  });
  return channels.map((c, k) => ({ ...c, buf: of(k) }));
};

const inPanel = new URLSearchParams(location.search).has("panel");

function Page() {
  const [settings, setSettings] = useState<ScopeSettings>({});
  const [live, setLive] = useState(false);
  const [run, setRun] = useState({ channels, version: 1, mount: 0 });
  window.run = (end, f, fresh) =>
    setRun((r) => ({ channels: wave(end, f), version: r.version + 1, mount: r.mount + (fresh ? 1 : 0) }));
  window.settings = settings;
  window.live = setLive;
  return (
    <div
      className={inPanel ? "panel" : undefined}
      style={{
        width: 900,
        height: 420,
        display: "grid",
        ...(inPanel ? { position: "fixed", bottom: 0, height: 240, overflow: "hidden" } : {}),
      }}
    >
      <Scope
        key={run.mount}
        name="scope1"
        channels={run.channels}
        version={run.version}
        live={live}
        settings={settings}
        onSettings={setSettings}
        taps={[
          { id: "gain.y", label: "gain.y", unit: "V" },
          { id: "sum.y", label: "sum.y" },
        ]}
        onTap={(id) => window.taps.push(id)}
        saveResults={{ shortcut: "Ctrl Alt S", run: (range) => void window.saved.push(range) }}
      />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
