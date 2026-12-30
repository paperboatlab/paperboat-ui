// The marks appMarkBrowser.test.ts looks at: one at rest in a corner, one that folds only when clicked, or the splash.
import { createRoot } from "react-dom/client";
import { AppMark } from "../src/icons/AppMark.tsx";
import { Splash } from "../src/icons/Splash.tsx";

createRoot(document.getElementById("root")!).render(
  location.search === "?splash" ? (
    <Splash app="simplicial" say="Starting" />
  ) : (
    <>
      <span id="corner">
        <AppMark app="julix" size={48} idle />
      </span>
      <span id="clicked">
        <AppMark app="malachite" size={48} />
      </span>
    </>
  ),
);
