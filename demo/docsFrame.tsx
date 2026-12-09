// A page of the docs export as the F1 docs panel shows it (`?embed&bare`), standing in for Malachite's exported page
// (malachite#276, stage 7) on the reader's guide: the page frame without the reader's bar, contents or foot. Each page
// is its own load (`?page=<id>`, `#heading`), and it tells the window around it where it is (READER_PAGE), as the
// export's page does. docs.html shows it in the panel; ?theme=dark.
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { READER_PAGE } from "../src/help/docsPanelModel.ts";
import { ReaderPage } from "../src/reader/index.ts";
import { findPage, placeOf } from "../src/reader/readerModel.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { GUIDE, pageOf } from "../test/fixtures/readerGuide.ts";

const q = new URLSearchParams(location.search);
const id = q.get("page") || "index";

// Malachite's note styles stand in for its renderer's (the app's own, not the kit's), as in reader.tsx
const NOTE = `
*, *::before, *::after { box-sizing: border-box; }
.demo-bare { height: 100vh; display: flex; }
.demo-bare > .pb-reader-page { border: 0; border-radius: 0; background: var(--surface-panel); }
.pb-reader-doc { font: var(--size-sm)/1.6 var(--font-sans); color: var(--text); }
.pb-reader-doc :is(h1, h2) { font-family: var(--font-brand); font-weight: 600; line-height: 1.2; margin: 0.9em 0 0.4em; }
.pb-reader-doc h1 { font-size: var(--size-xl); margin-top: 0; }
.pb-reader-doc h2 { font-size: 22px; }
.pb-reader-doc a { color: var(--accent-text); text-decoration-color: var(--line-strong); text-underline-offset: 3px; }
.pb-reader-doc table { border-collapse: collapse; margin: 10px 0; }
.pb-reader-doc :is(th, td) { border: 1px solid var(--line-strong); padding: 6px 10px; text-align: left; }
`;

/** Another page of the export: a load of its own, as a link in an exported page is. */
const go = (page: string) => {
  const next = new URLSearchParams(q);
  next.set("page", page);
  location.href = `?${next.toString().replace(/=(&|$)/g, "$1")}`;
};

function Frame() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const place = placeOf(GUIDE, id);
  const { html } = pageOf(id, findPage(GUIDE, id)?.title ?? id);
  useEffect(() => {
    parent.postMessage({ type: READER_PAGE, page: id }, "*");
    const at = location.hash.slice(1);
    if (at) document.getElementById(decodeURIComponent(at))?.scrollIntoView({ block: "start" });
  }, []);
  return (
    <div className="demo-bare">
      <style>{NOTE}</style>
      <ReaderPage
        crumbs={place.crumbs}
        path={place.page?.path}
        at={place.at}
        count={place.count}
        prev={place.prev}
        next={place.next}
        onGo={go}
        foot={false}
      >
        {/* a link to another page of the export (`stations/wiring.html`) loads it */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the clicks are the note's own links' */}
        <div
          onClick={(e) => {
            const a = (e.target as Element).closest("a");
            const href = a?.getAttribute("href");
            if (!href?.endsWith(".html")) return;
            e.preventDefault();
            go(href.slice(0, -5));
          }}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: the fixture's note, as Malachite's renderer gives it
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </ReaderPage>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Frame />);
