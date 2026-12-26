// The page transferBrowser.test.ts opens in Chromium: the export dialog over an export that goes until it is stopped
// (`?stop=0`: one that can't be; `?keyWhy=`: a kind whose key is off, with why). `window.did` is what the app heard.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { TransferDialog } from "../src/index.ts";

const did: string[] = [];
Object.assign(window, { did });
const FMU = { id: "fmu", name: "FMU", types: ["fmu"], line: "For any FMI tool" };

const keyWhy = new URLSearchParams(location.search).get("keyWhy") ?? undefined;

function App() {
  const [busy, setBusy] = useState("");
  const stop = () => {
    did.push("stop");
    setBusy("");
  };
  return (
    <TransferDialog
      kinds={{ export: [{ ...FMU, keyWhy }] }}
      subject="Lab.Tank"
      body={() => null}
      say={() => "Builds the model"}
      busy={busy}
      onStop={new URLSearchParams(location.search).get("stop") === "0" ? undefined : stop}
      onRun={() => {
        did.push("run");
        setBusy("Building the FMU…");
      }}
      onClose={() => did.push("close")}
    />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
