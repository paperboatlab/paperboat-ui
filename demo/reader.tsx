// Malachite reader's frame (paperboat-ui#300; the approved mockup malachite-reader-4ed7) on the mockup's Simplicial user
// guide: `npm run demo`, then open demo/reader.html. Resize the window to 480 px for the narrow fit (Ctrl B lays the
// contents over the page). ?theme=dark, ?bar=hub (the hub's own title and icon in place of "Malachite reader"),
// ?other=hidden (other_pages = "hidden"), ?page=<id> (stations/wiring by default; glossary is an Other page).
// readerBrowser.test.ts opens this page too: window.reader says where it is.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Reader } from "../src/reader/index.ts";
import { findPage } from "../src/reader/readerModel.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { GUIDE, pageOf } from "../test/fixtures/readerGuide.ts";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.app = "malachite";
const contents = q.get("other") === "hidden" ? { root: GUIDE.root } : GUIDE;
const hubBar = q.get("bar") === "hub";

// Malachite's note styles stand in for its renderer's here (the app's own, not the kit's): headings in Funnel Display
const NOTE = `
.pb-reader-doc { font: var(--size-sm)/1.6 var(--font-sans); color: var(--text); }
.pb-reader-doc :is(h1, h2) { font-family: var(--font-brand); font-weight: 600; line-height: 1.2; margin: 0.9em 0 0.4em; }
.pb-reader-doc h1 { font-size: var(--size-xl); margin-top: 0; }
.pb-reader-doc h2 { font-size: 22px; }
.pb-reader-doc a { color: var(--accent-text); text-decoration-color: var(--line-strong); text-underline-offset: 3px; }
.pb-reader-doc table { border-collapse: collapse; margin: 10px 0; }
.pb-reader-doc :is(th, td) { border: 1px solid var(--line-strong); padding: 6px 10px; text-align: left; }
`;

const w = window as unknown as { reader: { page: string; went: string[] } };
w.reader = { page: "", went: [] };

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [cur, setCur] = useState(q.get("page") ?? "stations/wiring");
  const page = findPage(contents, cur);
  const [note] = useState(() => new Map<string, ReturnType<typeof pageOf>>());
  if (!note.has(cur)) note.set(cur, pageOf(cur, page?.title ?? cur));
  const { html, headings } = note.get(cur)!;
  w.reader.page = cur;
  return (
    <div style={{ height: "100vh", color: "var(--text)", font: "13px var(--font-sans)" }}>
      <style>{`*, *::before, *::after { box-sizing: border-box; } ${NOTE}`}</style>
      <Reader
        contents={contents}
        current={cur}
        onGo={(id) => {
          w.reader.went.push(id);
          setCur(id);
        }}
        hub="Simplicial user guide"
        title={hubBar ? "Simplicial user guide" : undefined}
        icon={hubBar ? "marks/simplicial/icon.png" : undefined}
        headings={headings}
        onSearch={() => {}}
        windowKeys={false}
        help="malachite.page.reader"
      >
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: the fixture's note, as Malachite's renderer gives it */}
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </Reader>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
