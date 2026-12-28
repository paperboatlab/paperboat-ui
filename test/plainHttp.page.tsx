// The page plainHttp.test.ts opens over plain http at a name that isn't this computer's: what a page of a shared hub
// does as it starts, a path to copy, and the screenshot's commands.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { useScreenshot } from "../src/annotate/Screenshot.tsx";
import { Toasts, useToasts } from "../src/feedback/Toasts.tsx";
import { sha256Hex } from "../src/index.ts";
import { useSharedHub } from "../src/workspace/SharedHub.tsx";

function App() {
  useSharedHub("julix", "models/pendulum.jl");
  const { toasts, show, dismiss, copy } = useToasts();
  const shot = useScreenshot({ app: "julix", notify: show });
  return (
    <>
      <button type="button" onClick={() => void copy("models/pendulum.jl", "Path")}>
        Copy path
      </button>
      <pre>{JSON.stringify(shot.commands.map((c) => [c.enabled, c.why]))}</pre>
      <output>{sha256Hex(new TextEncoder().encode("models/pendulum.jl"))}</output>
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
