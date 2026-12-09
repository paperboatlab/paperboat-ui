// The page split.test.ts drives (border-box, as the apps set it): as Julix lays out its editor and Figure panel, a
// Split whose end pane is a right Panel that hides to its slim bar (the pane 38 px then, as Julix sizes it).
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Panel } from "../src/layout/Panel.tsx";
import { Split } from "../src/layout/Split.tsx";

function Page() {
  const [hidden, setHidden] = useState(false);
  const [size, setSize] = useState(400);
  return (
    <div style={{ display: "flex", height: "100vh" }}>
      <Split
        sized="end"
        size={hidden ? 38 : size}
        defaultSize={400}
        min={320}
        otherMin={320}
        onSize={setSize}
        onHidden={() => setHidden(true)}
        label="Figure width"
      >
        <section className="panel ed">the editor</section>
        <Panel
          name="Figure"
          side="right"
          hidden={hidden}
          onHidden={setHidden}
          icon="file-media"
          width={size}
          className="figp"
        >
          a figure
        </Panel>
      </Split>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
