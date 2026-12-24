// Malachite reader's frame (paperboat-ui#300; the approved mockup malachite-reader-4ed7) on the mockup's Simplicial user
// guide: `npm run demo`, then open demo/reader.html. Resize the window to 480 px for the narrow fit (Ctrl B lays the
// contents over the page). ?theme=dark, ?bar=hub (the hub's own title and icon in place of "Malachite reader"),
// ?other=hidden (other_pages = "hidden"), ?groups (captions over two of the chapters), ?outline=hidden (On this page
// opens hidden, as reader.toml's on_this_page says; its slim bar shows it again, the choice kept as `pb-demo-outline`), ?page=<id> (stations/wiring by default; glossary is an Other page).
// ?docs: the docs site (paperboat-ui#330; the mockup malachite-reader-docs-3fa5): Simplicial's own bar with the guides'
// key and the version key, ?version=next for a next build (the Unreleased line), and Search over every guide (type
// "wire"; other guides' results come from the fixture's merged search).
// ?links: a hub's own links in the bar; ?accent=purple (vermilion, blue, green, slate): the hub's accent.
// readerBrowser.test.ts opens this page too: window.reader says where it is.
import { useState } from "react";
import type { SearchItem } from "../src/commands/Search.tsx";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Reader, ReaderSearch } from "../src/reader/index.ts";
import {
  findPage,
  type GuideHit,
  type ReaderAccent,
  type ReaderDocs,
  readingOrder,
} from "../src/reader/readerModel.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { GUIDE, GUIDES, OTHER_PAGES, VERSIONS, pageOf } from "../test/fixtures/readerGuide.ts";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.app = "malachite";
// ?groups: the chapters in two groups (the headings above toctree blocks, paperboat-ui#417)
const GROUPED = {
  ...GUIDE,
  root: {
    ...GUIDE.root,
    kids: (GUIDE.root.kids ?? []).map((k, i) =>
      i === 0 ? { ...k, group: "Start here" } : i === 2 ? { ...k, group: "Reference" } : k,
    ),
  },
};
const base = q.has("groups") ? GROUPED : GUIDE;
const contents = q.get("other") === "hidden" ? { root: base.root } : base;
const site = q.has("docs");
const hubBar = q.get("bar") === "hub" || site;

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

const w = window as unknown as { reader: { page: string; went: string[]; version: string; guide: string } };
w.reader = { page: "", went: [], version: "", guide: "simplicial" };

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [cur, setCur] = useState(q.get("page") ?? "stations/wiring");
  const page = findPage(contents, cur);
  const [note] = useState(() => new Map<string, ReturnType<typeof pageOf>>());
  if (!note.has(cur)) note.set(cur, pageOf(cur, page?.title ?? cur));
  const { html, headings } = note.get(cur)!;
  w.reader.page = cur;
  const [version, setVersion] = useState(q.get("version") ?? "0.4.0");
  w.reader.version = version;
  const [searching, setSearching] = useState(false);
  const docs: ReaderDocs | undefined = site
    ? {
        guides: GUIDES.map((g) => (version === "next" ? { ...g, version: "next" } : g)),
        guide: "simplicial",
        onGuide: (id) => {
          w.reader.guide = id;
        },
        versions: VERSIONS,
        version,
        onVersion: setVersion,
        more: [{ id: "site", label: "paperboatlab.org", run: () => {} }],
      }
    : undefined;
  // search: the pages' titles, the pages whose note holds what is typed, and the other guides' (the merged search)
  const pages = readingOrder(contents.root);
  const items: SearchItem[] = pages.map((p) => ({
    id: p.id,
    label: p.title,
    group: "Pages",
    icon: "file",
    run: () => setCur(p.id),
  }));
  // a page's words: its note without tags, and without the See also list every fixture page ends with
  const words = (id: string, title: string) =>
    pageOf(id, title)
      .html.replace(/<h2 id="see">.*$/s, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
  const inText = (t: string): SearchItem[] => {
    const k = t.trim().toLowerCase();
    if (k.length < 2) return [];
    return pages.flatMap((p) => {
      const text = words(p.id, p.title),
        at = text.toLowerCase().indexOf(k);
      if (at < 0) return [];
      const detail = `…${text.slice(Math.max(0, at - 24), at + k.length + 36).trim()}…`;
      return [
        { id: `${p.id}:text`, label: p.title, group: "In the text", icon: "file", detail, run: () => setCur(p.id) },
      ];
    });
  };
  const others = (t: string): GuideHit[] =>
    t.length < 2
      ? []
      : OTHER_PAGES.filter(([, , label, where]) => `${label} ${where}`.toLowerCase().includes(t.toLowerCase())).map(
          ([guide, id, label, detail]) => ({ guide, id, label, detail, run: () => (w.reader.guide = guide) }),
        );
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
        title={site ? "Simplicial" : hubBar ? "Simplicial user guide" : undefined}
        icon={hubBar ? "marks/simplicial/icon.png" : undefined}
        headings={headings}
        onSearch={() => setSearching(true)}
        docs={docs}
        links={
          q.has("links")
            ? [
                { title: "paperboatlab.org", icon: "mark-paperboat", url: "https://paperboatlab.org" },
                { title: "Simplicial on GitHub", icon: "github", url: "https://github.com/paperboatlab/simplicial" },
              ]
            : undefined
        }
        accent={(q.get("accent") as ReaderAccent) ?? undefined}
        windowKeys={false}
        outline={q.get("outline") === "hidden" ? "hidden" : "shown"}
        outlineStore="pb-demo-outline"
        help="malachite.page.reader"
      >
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: the fixture's note, as Malachite's renderer gives it */}
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </Reader>
      {searching && (
        <ReaderSearch
          docs={docs}
          name={site ? "Simplicial" : "Simplicial user guide"}
          items={items}
          inText={inText}
          others={site ? others : undefined}
          onClose={() => setSearching(false)}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
