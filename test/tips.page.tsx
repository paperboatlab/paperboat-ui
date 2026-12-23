// Test page for tipsBrowser.test.ts: a bar fitted to its window (useBarFit) with a part that has tooltips of its own
// (tipsRef), and a key that has only the bar's. `window.say` changes what the part's button says.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Icon, Key, tipsRef, useBarFit } from "../src/index.ts";

function Page() {
  const bar = useBarFit();
  const [says, setSays] = useState("Latest on release: 0.12.1\nYou have the latest version");
  (window as unknown as { say: (words: string) => void }).say = setSays;
  return (
    <div className="win" style={{ display: "block", height: "auto" }}>
      <header ref={bar} className="bar">
        <span ref={tipsRef} className="well-pair">
          <button type="button" className="well-part" id="own" data-tip={says} aria-label="Version 0.12.1">
            <span className="bar-label">0.12.1</span>
            <Icon name="refresh" size={14} />
          </button>
        </span>
        <span className="bend">
          <Key icon="search" id="bars" title="Commands">
            <span className="bar-label">A key whose long label leaves a narrow window no room for the full bar</span>
          </Key>
        </span>
      </header>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
