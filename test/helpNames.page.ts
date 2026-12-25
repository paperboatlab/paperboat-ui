// Help on a class whose name is wider than its page (helpNamesBrowser.test.ts).
import "../src/tokens.css";
import "../src/ui.css";
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { HelpWindow } from "../src/help/Help.tsx";

const name = "Modelica.Electrical.PowerElectronics.VoltageControlledPulseWidthModulatorForThreePhaseBridges";
const provider = {
  items: () => [{ id: "class", title: name }],
  page: () => ({ title: name, kind: "class", text: `${name} sets the pulses of a bridge.` }),
};
createRoot(document.getElementById("root")!).render(h(HelpWindow, { app: "Articula", provider, onClose: () => {} }));
