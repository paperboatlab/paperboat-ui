// The page playbackBrowser.test.ts drives: the play clock, its steps in window.steps; window.halt() stops it.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { usePlayClock } from "../../src/plot/playback.ts";

declare global {
  interface Window {
    steps: number[];
    halt: () => void;
  }
}
window.steps = [];

function Clock() {
  const [playing, setPlaying] = useState(true);
  window.halt = () => setPlaying(false);
  usePlayClock(playing, (seconds) => void window.steps.push(seconds));
  return <p>{playing ? "playing" : "stopped"}</p>;
}
createRoot(document.getElementById("root")!).render(<Clock />);
