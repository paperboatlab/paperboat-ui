// Make a package as makeRoomBrowser.test.ts reads it: an app's two files, and with ?long paths and a source file too long
// for one line.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { MakePackageDialog } from "../src/packages/MakePackageDialog.tsx";

const nothing = () => {};
const long = new URLSearchParams(location.search).has("long");
const paths = long
  ? ["notes/lab/2026/templates/experiment-on-the-inverted-pendulum.md", "notes/lab/2026/templates/weekly-check.md"]
  : ["templates/experiment.md", "templates/weekly-check.md"];
createRoot(document.getElementById("root")!).render(
  <MakePackageDialog
    files={paths.map((path) => ({ path, takes: "Malachite templates", chosen: true }))}
    onToggle={nothing}
    onAddFiles={nothing}
    lead="From Malachite: the files you chose. Notes become templates (New note › From a template); add files of other kinds if you like."
    name="labnotes"
    onName={nothing}
    becomes={[{ goesTo: "Malachite templates · Malachite", name: "labnotes", from: "2 .md" }]}
    needs={long ? [{ what: "control ^0.3.1", from: "experiment-on-the-inverted-pendulum.md" }] : []}
    licence="CC-BY-4.0"
    onLicence={nothing}
    hub="tank-lab"
    where="hub"
    onWhere={nothing}
    onPickFolder={nothing}
    installNow
    onInstallNow={nothing}
    onMake={nothing}
    onClose={nothing}
  />,
);
