// The page variableRowBrowser.test.ts opens in Chromium: a variables list as an app shows it, with an editor in the open
// row (a Select and a ⋯ menu), a toast, a window read beside the work and a place that is none of these.
// window.state says which row is open, what the Select holds and what the ⋯ menu ran; window.show shows a toast.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { MenuKey, Select, Toasts, useToasts, VariableGroup, VariableList, VariableRow } from "../src/index.ts";

const w = window as unknown as {
  show: ReturnType<typeof useToasts>["show"];
  state: { open: string | null; unit: string; ran: number };
};

function App() {
  const [open, setOpen] = useState<string | null>(null);
  const [unit, setUnit] = useState("N");
  const [ran, setRan] = useState(0);
  const { toasts, show, dismiss } = useToasts();
  w.show = show;
  w.state = { open, unit, ran };
  const row = (name: string) => ({
    name,
    type: "number",
    value: "0.4",
    open: open === name,
    onOpen: () => setOpen(open === name ? null : name),
    onDismiss: () => setOpen(null),
  });
  return (
    <>
      <div style={{ width: 300, margin: 16 }}>
        <VariableList>
          <VariableGroup title="pid">
            <VariableRow {...row("kp")}>
              <Select
                label="Unit"
                value={unit}
                options={[
                  { value: "N", label: "newton" },
                  { value: "lbf", label: "pound-force" },
                ]}
                onChange={setUnit}
              />
              <MenuKey menu="More" items={[{ id: "reset", label: "Reset", run: () => setRan((n) => n + 1) }]}>
                ⋯
              </MenuKey>
            </VariableRow>
            {/* its head can be dragged to a field, as Julix's can: a click on it still opens it */}
            <VariableRow {...row("ki")} onDragStart={() => {}}>
              <small>1 use: pid.ki</small>
            </VariableRow>
          </VariableGroup>
        </VariableList>
      </div>
      <p id="elsewhere" style={{ margin: 16 }}>
        The plot
      </p>
      <p id="beside" data-beside style={{ margin: 16 }}>
        A window beside the work
      </p>
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
