// The page placeInBrowser.test.ts opens in Chromium: blocks of 40 px down a column, and a mark put beside one of them
// by its rectangle, with the page at the interface scale of a browser tab (`?scale=1.25`), as an app's block handle is.
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { applyScale, placeIn } from "../src/index.ts";

const scale = Number(new URLSearchParams(location.search).get("scale") ?? 1) as 0.75 | 1 | 1.25;
applyScale(scale);

function App() {
  const host = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ top: 0, left: 0 });
  useLayoutEffect(() => {
    const block = host.current!.querySelector("#block-9")!.getBoundingClientRect();
    const box = placeIn(host.current!, block);
    setAt({ top: box.top, left: box.left - 30 });
  }, []);
  return (
    <div ref={host} style={{ position: "relative", margin: 20, paddingLeft: 40 }}>
      {Array.from({ length: 16 }, (_, i) => (
        <div key={i} id={`block-${i}`} style={{ height: 40 }}>
          block {i}
        </div>
      ))}
      <div id="mark" style={{ position: "absolute", width: 20, height: 40, ...at }} />
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
