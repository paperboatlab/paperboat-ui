// The page smallCardsBrowser.test.ts drives: a Board's small cards at widths a Board has, and its controls before a run.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import {
  ChoiceInstrument,
  DisplayInstrument,
  SpeakerInstrument,
  SwitchInstrument,
} from "../../src/plot/InstrumentFaces.tsx";
import { Instrument } from "../../src/plot/Instrument.tsx";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";
const K = "2 × 2 matrix: 1, 0; 0.5, 1";
const none = () => {};
const temperature = <DisplayInstrument name="display-temperature" detail="temperature.y" latest={21.4} />;
const cards = {
  whole: { width: 235, card: temperature },
  "part of its source": { width: 159, card: temperature },
  "no source": { width: 122, card: temperature },
  "too long": { width: 97, card: temperature },
  matrix: { width: 122, card: <DisplayInstrument name="display-gains" detail="gains.y" latest={K} /> },
  graph: { width: 122, card: <Instrument name="graph-temperature" detail="temperature.y" value="21.375" /> },
  sound: { width: 250, card: <SpeakerInstrument name="speaker" samples={undefined} live={false} /> },
  hold: { width: 159, card: <SwitchInstrument name="hold" on={false} live={false} momentary onInput={none} /> },
  choice: {
    width: 250,
    card: <ChoiceInstrument name="drink" options={["Negroni", "Spritz"]} index={0} live={false} onChoose={none} />,
  },
};
createRoot(document.getElementById("root")!).render(
  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: 8, background: "var(--surface-panel)" }}>
    {Object.entries(cards).map(([id, { width, card }]) => (
      <div key={id} id={id} style={{ width, height: 116 }}>
        {card}
      </div>
    ))}
  </div>,
);
