// A page of the docs export as the docs window shows it (`?embed`), standing in for Malachite's exported page on the
// reader's guide: the kit's Reader, which draws its window form there (WindowReader). Each page is its own load
// (`?page=<id>`, `#heading`), and it tells the window around it where it is (READER_PAGE), as the export's page does.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { READER_PAGE } from "../src/help/docsWindowModel.ts";
import { Reader, ReaderSearch } from "../src/reader/index.ts";
import { findPage, readingOrder } from "../src/reader/readerModel.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { GUIDE, pageOf } from "../test/fixtures/readerGuide.ts";

const q = new URLSearchParams(location.search);
const id = q.get("page") || "index";

// Malachite's note styles stand in for its renderer's (the app's own, not the kit's), as in reader.tsx
const NOTE = `
*, *::before, *::after { box-sizing: border-box; }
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
  useTheme("system"); // as the export's page does: the window around it gives it the app's theme
  const [{ html, headings }] = useState(() => pageOf(id, findPage(GUIDE, id)?.title ?? id));
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    parent.postMessage({ type: READER_PAGE, page: id }, "*");
    const at = location.hash.slice(1);
    if (at) document.getElementById(decodeURIComponent(at))?.scrollIntoView({ block: "start" });
    const key = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.key !== "k") return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const items = readingOrder(GUIDE.root).map((p) => ({
    id: p.id,
    label: p.title,
    group: "Pages",
    run: () => go(p.id),
  }));
  return (
    <div style={{ height: "100vh" }}>
      <style>{NOTE}</style>
      <Reader
        contents={GUIDE}
        current={id}
        onGo={go}
        hub="Simplicial user guide"
        title="Simplicial docs"
        icon="marks/simplicial/icon.png"
        headings={headings}
        onSearch={() => setSearching(true)}
        windowKeys={false}
        docs={{ versions: [{ id: "0.4.0" }], version: "0.4.0" }}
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
      </Reader>
      {searching && <ReaderSearch name="Simplicial docs" items={items} onClose={() => setSearching(false)} />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Frame />);
