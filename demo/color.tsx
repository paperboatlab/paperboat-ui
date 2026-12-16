// The colour wheel on its own page: `npm run demo`, then open demo/color.html (?theme=dark, ?app=malachite for the accent).
// The wheel as a panel in each theme, with the colours a caller gives it ready (the app's accent, red, gold, teal, black and
// white, read from the tokens in the theme they are shown in) and without; the key that opens it in a popover; and what each
// one reports, as `#rrggbb` with whether the change is done (a drag, a held key and the slider report as they move, and once
// more when they end). A wrong code changes nothing and is said. Arrow keys turn the wheel; Escape closes the popover.
import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/annotate/annotate.css";
import { ColorKey, ColorWheel } from "../src/controls/ColorWheel.tsx";
import type { ReadyColor } from "../src/controls/ColorWheel.tsx";
import { colorOf } from "../src/controls/colorOf.ts";

const q = new URLSearchParams(location.search);
if (q.get("app")) document.documentElement.dataset.app = q.get("app")!;
const app = document.documentElement.dataset.app ?? "julix";
document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";

/** The caller's ready colours, as the tokens give them in `scope`: its theme and its app. */
const READY: [string, string][] = [
  ["Accent", "var(--accent)"],
  ["Red", "var(--danger)"],
  ["Gold", "var(--trace-5)"],
  ["Teal", "var(--trace-2)"],
  ["Black", "var(--black)"],
  ["White", "var(--white)"],
];
const readyIn = (scope: Element): ReadyColor[] => READY.map(([name, css]) => ({ name, color: colorOf(css, scope) }));

/** What a picker reported last: the code, and `done` or `live`. */
function Reported({ log }: { log: string[] }) {
  return (
    <output
      className="demo-log"
      aria-live="polite"
      style={{ font: "var(--size-meta) var(--font-mono)", color: "var(--text-muted)" }}
    >
      {log.length ? log.join("  ") : "nothing yet"}
    </output>
  );
}

function Side({ theme, start, withReady }: { theme: "light" | "dark"; start: string; withReady: boolean }) {
  const scope = useRef<HTMLDivElement>(null);
  const [color, setColor] = useState(start);
  const [log, setLog] = useState<string[]>([]);
  const [ready, setReady] = useState<ReadyColor[]>([]);
  return (
    <div
      ref={(el) => {
        scope.current = el;
        if (el && withReady && !ready.length) setReady(readyIn(el));
      }}
      // the marks' scope (annotate.css) gives the app's accent in this theme, as the pen's ready colours read it
      className={`pb-marks theme-${theme}`}
      data-app={app}
      style={{
        padding: 22,
        borderRadius: "var(--radius-xl)",
        background: "var(--surface-ground)",
        color: "var(--text)",
        border: "1px solid var(--line)",
        display: "grid",
        gap: 10,
        width: 258,
        boxSizing: "border-box",
      }}
    >
      <div className="popover pb-color-pop" style={{ position: "static" }}>
        <ColorWheel
          value={color}
          ready={withReady ? ready : undefined}
          label={`${theme} colour`}
          onChange={(c, done) => {
            setColor(c);
            setLog((l) => [`${c}${done ? " done" : ""}`, ...l].slice(0, 3));
          }}
        />
      </div>
      <Reported log={log} />
    </div>
  );
}

function KeyDemo() {
  const [color, setColor] = useState("#4e62d9");
  const [log, setLog] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [ready] = useState(() => readyIn(document.documentElement));
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <span style={{ fontSize: "var(--size-2xs)", color: "var(--text-muted)" }}>Colour</span>
      <ColorKey
        value={color}
        ready={ready}
        label="Colour"
        onOpenChange={setOpen}
        onChange={(c, done) => {
          setColor(c);
          setLog((l) => [`${c}${done ? " done" : ""}`, ...l].slice(0, 3));
        }}
      />
      <span style={{ font: "var(--size-meta) var(--font-mono)", color: "var(--text-muted)" }}>
        {open ? "open" : "closed"}
      </span>
      <Reported log={log} />
    </div>
  );
}

function Page() {
  return (
    <div
      style={{
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "var(--size-sm)/1.5 var(--font-sans)",
        minHeight: "100vh",
      }}
    >
      <main style={{ maxWidth: 980, margin: "0 auto", padding: "32px 24px 64px", display: "grid", gap: 28 }}>
        <h1 style={{ margin: 0, font: "600 var(--size-xl)/1.2 var(--font-display)" }}>The colour wheel</h1>
        <section style={{ display: "grid", gap: 10 }}>
          <h2 style={{ margin: 0, font: "600 var(--size-md) var(--font-sans)" }}>The panel, in each theme</h2>
          <p style={{ margin: 0, maxWidth: "70ch", color: "var(--text-muted)" }}>
            Hue goes round, strength out from the middle, and the wheel dims with the brightness, so the colour under
            the press is the colour you get. The arrow keys turn it (Shift: bigger steps). Type or paste a code under
            it; a wrong one changes nothing and is said. Ready colours, when the caller gives them, are one click each.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
            <Side theme="light" start="#d92d20" withReady />
            <Side theme="dark" start="#8fd14f" withReady />
            <Side theme="light" start="#4e62d9" withReady={false} />
          </div>
        </section>
        <section style={{ display: "grid", gap: 10 }}>
          <h2 style={{ margin: 0, font: "600 var(--size-md) var(--font-sans)" }}>The key</h2>
          <p style={{ margin: 0, maxWidth: "70ch", color: "var(--text-muted)" }}>
            It shows the colour and opens the panel under it. Escape closes the panel and nothing else, and the focus
            goes back to the key.
          </p>
          <KeyDemo />
        </section>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
