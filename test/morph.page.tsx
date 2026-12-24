// The page morphBrowser.test.ts opens: an app's window with its bar, a panel and <Morph>, as each app mounts it (?app=julix).
// ?at=200 switches to Simplicial 200 ms after the card of the way here is seen, as Switch app does; an error is told to
// the server (/failed).
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Morph, openInApp } from "../src/workspace/index.ts";

const q = new URLSearchParams(location.search);
const app = q.get("app") ?? "julix";
const label = (name: string) => name[0].toUpperCase() + name.slice(1);
document.title = label(app);
document.documentElement.dataset.app = app;

createRoot(document.getElementById("root")!).render(
  <>
    <Morph app={app} label={label(app)} />
    <header className="topbar">{label(app)}</header>
    <main data-focus style={{ position: "absolute", inset: "60px 200px 40px" }}>
      {label(app)}
    </main>
  </>,
);

const at = q.get("at");
const go = () =>
  openInApp(
    { app: "simplicial", label: "Simplicial" },
    async () => ({ url: `${location.origin}${location.pathname}?app=simplicial` }),
    { mode: "morph" },
  ).catch((e: Error) => fetch(`/failed?${encodeURIComponent(e.message)}`));
const seen = () =>
  document.querySelector(".morph.arriving") ? setTimeout(go, Number(at)) : requestAnimationFrame(seen);
if (at) seen();
