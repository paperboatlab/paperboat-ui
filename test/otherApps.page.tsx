// The page otherAppsBrowser.test.ts drives: Settings › General as every app draws it, in the dialog. `?theme=dark`,
// `?dir=rtl`, `?scale=1.25`. window.settings is what the app holds.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { GeneralSettings, Settings, useScale, useTheme } from "../src/index.ts";
import { parseSettings } from "../src/workspace/settings.ts";
import type { Scale } from "../src/theme/scale.ts";

// every app sets this on all it draws; the dialog's size counts on it
document.head.insertAdjacentHTML("beforeend", "<style>*, *::before, *::after { box-sizing: border-box; }</style>");

const q = new URLSearchParams(location.search);
document.documentElement.dir = q.get("dir") ?? "ltr";

function Page() {
  const [settings, setSettings] = useState(() => parseSettings({ theme: q.get("theme") ?? "light" }));
  (window as unknown as { settings: unknown }).settings = settings;
  useTheme(settings.theme);
  useScale(Number(q.get("scale") ?? 1) as Scale);
  const set = (key: string, value: unknown) => setSettings((s) => parseSettings({ ...s, [key]: value }));
  return (
    <Settings
      app="Simplicial"
      onClose={() => {}}
      pages={[
        {
          id: "general",
          label: "General",
          icon: "settings-gear",
          body: <GeneralSettings settings={settings} set={set} preview />,
        },
      ]}
    />
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
