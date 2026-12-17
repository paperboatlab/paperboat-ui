// The page splashBrowser.test.ts opens in Chromium, and the PR's screenshots: the start screen of an app whose runtime
// can't start, its reason under the line in red. `?theme=dark`.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Splash, useTheme } from "../src/index.ts";

const q = new URLSearchParams(location.search);

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  return (
    <Splash
      app="julix"
      say="Julia didn't start"
      detail="paperboatd: julia 1.11.5 can't run here, as podman is installed but not running: start podman, or install docker, then press Retry (/run/user/1000/paperboat/runtimes/julia-1.11.5.sock)"
      failed
      onRetry={() => {}}
      onLog={() => {}}
    />
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
