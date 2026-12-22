// The page bannerBrowser.test.ts opens: a Banner over a text in a panel of `?width=` px, and a floating one. `?theme=dark`.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { Banner } from "../src/feedback/Banner.tsx";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") ?? "light";

createRoot(document.getElementById("root")!).render(
  <>
    <div id="panel" style={{ width: Number(q.get("width") ?? 600) }}>
      <Banner
        icon="trash"
        keys={
          <>
            <Key size="sm">Restore</Key>
            <Key size="sm">Save as…</Key>
            <Key size="sm">Download copy</Key>
          </>
        }
      >
        Moved to the trash
      </Banner>
      <pre id="text">x = 1</pre>
    </div>
    <Banner float keys={<Key size="sm">Try now</Key>}>
      No connection · You can keep typing
    </Banner>
  </>,
);
