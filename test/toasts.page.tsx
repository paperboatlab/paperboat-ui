// The page toastsBrowser.test.ts opens in Chromium, and the PR's screenshots: the kit's toasts as an app shows them,
// bottom right, with `window.show(news)` and `window.dismiss(id)` for the test to drive, and a clock in `window.ticks`
// that re-renders the app every 200 ms as a Launcher's store does. `?theme=dark`, `?bell` for the bar's Notifications key beside them.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Notifications, Toasts, useTheme, useToasts } from "../src/index.ts";

const q = new URLSearchParams(location.search);
const w = window as unknown as {
  show: ReturnType<typeof useToasts>["show"];
  ticks: number;
};

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const bell = useToasts();
  const { toasts, show, dismiss } = bell;
  const [, tick] = useState(0);
  w.show = show;
  // an app's store polls and re-renders it: a toast's timer must not start again on every render
  useEffect(() => {
    if (!q.has("ticks")) return;
    const t = setInterval(() => tick((n) => (w.ticks = n + 1)), 200);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      {q.has("bell") && (
        <div style={{ position: "absolute", top: 8, right: 8 }}>
          <Notifications {...bell} />
        </div>
      )}
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
