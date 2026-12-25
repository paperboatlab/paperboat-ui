// The page messageFrameBrowser.test.ts opens in Chromium: a message list too short for its cards, so it scrolls, as a
// Console's Problems does. A click or Enter picks a card. `?theme=dark`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { type Message, MessageList, useTheme } from "../src/index.ts";

const messages: Message[] = [
  { level: "error", text: "Variable g not found in scope Tank.", file: "Tank.mo", line: 12, column: 5 },
  { level: "warning", text: "Parameter c has no value: its start value is used.", file: "Tank.mo", line: 4 },
  { level: "info", text: "Check of Tank completed with 2 messages." },
  { level: "error", text: "Too few equations for the unknowns of Valve.", file: "Valve.mo", line: 8 },
];

function App() {
  useTheme(new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light");
  const [selected, setSelected] = useState<Message | null>(null);
  return (
    <div
      style={{
        background: "var(--surface-panel)",
        boxSizing: "border-box",
        height: 220,
        padding: 12,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <MessageList messages={messages} selected={selected} onSelect={setSelected} />
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
