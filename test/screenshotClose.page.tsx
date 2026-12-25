// The page screenshotCloseBrowser.test.ts drives: an app with Screenshot and annotate wired in, over a stand-in for the
// browser's capture (a plain picture of the window's size) and a save and a clipboard that take anything. ?theme=dark.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { useScreenshot } from "../src/annotate/index.ts";
import { useShortcuts } from "../src/commands/commands.ts";

const page = window as unknown as { saves: number; copies: number };
page.saves = 0;
page.copies = 0;
document.documentElement.dataset.app = "malachite";
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";
Object.defineProperty(navigator, "clipboard", { value: { write: async () => void page.copies++ }, configurable: true });

const picture = document.createElement("canvas");
picture.width = innerWidth;
picture.height = innerHeight;
const g = picture.getContext("2d")!;
g.fillStyle = "#789";
g.fillRect(0, 0, picture.width, picture.height);

const source = async () => ({ frame: async () => picture.toDataURL("image/png"), stop: () => {} });

function App() {
  const shot = useScreenshot({
    app: "malachite",
    folder: "notes",
    source,
    save: async () => {
      page.saves++;
    },
  });
  useShortcuts(shot.commands);
  return (
    <>
      <button type="button" className="key" id="shoot" onClick={() => shot.commands[0].run()}>
        Screenshot and annotate…
      </button>
      {shot.element}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
