# The reader's parts

`@paperboatlab/ui/reader` draws Malachite reader: a hub read as a book, with nothing to edit and no cell to run. Read
mode (Ctrl K › Open in reader), the site export and its `<malachite-reader>` embed, and F1's docs panel all show this
frame. The kit only draws it. Malachite builds the contents from the hub's toctree blocks, renders the notes and loads
the pages (malachite#276, stages 1, 2 and 5).

The design is the approved mockup `malachite-reader-4ed7` in the design documents hub (`Malachite/Malachite reader.md`),
and [ui-example.html](../ui-example.html) draws it in its Reader section. `npm run demo`, then `demo/reader.html`, shows
it on the mockup's guide (`?theme=dark`, `?bar=hub`, `?other=hidden`, `?page=glossary`, and `?docs` for the docs site,
with `&version=next` for a next build).

## The frame

```tsx
import { Reader } from "@paperboatlab/ui/reader";

<Reader
  contents={contents}              // the start note and its chapters, and the Other pages
  current="stations/wiring"        // the page shown
  onGo={(id) => load(id)}          // a row, previous or next, a crumb: the app loads it and passes it back as current
  hub="Simplicial user guide"      // the hub's name, in the default bar's well
  title={conf.title}               // reader.toml's title and icon: the hub's own lockup in place of "Malachite reader"
  icon={conf.icon}
  headings={headings}              // the page's headings, for On this page
  onSearch={() => openSearch()}    // Search (Ctrl K); left out, no Search key
  help="malachite.page.reader"
>
  <div dangerouslySetInnerHTML={{ __html: page.html }} />
</Reader>
```

- `contents.root` is the start note. Its title is the guide's name, and its `kids` are the chapters. A chapter's `kids`
  are its sections and pages. Each entry has an `id` (the app's, such as the page's path without `.md`), a `title`
  (the note's title, never its file name), a `path` shown in the foot, and optionally a `number`.
- `contents.other` holds the notes that are in no toctree. They are listed apart under Other pages in muted ink and have
  no previous or next. Leave it out when the hub sets `other_pages = "hidden"`.
- `bar={false}` draws the reader without its bar, for F1's docs panel. `windowKeys={false}` leaves out the window keys,
  for an embed. `keysOn="frame"` hears Ctrl B only while the focus is inside the reader, for an element on another
  site's page, where two readers may sit side by side and the page has keys of its own. `margin` picks the note
  column's measure (below).

## The parts

Each part can also be used on its own:

| Part | What it draws |
| --- | --- |
| `ReaderBar`, `ReaderLockup` | The bar. By default it shows Malachite's mark and "Malachite reader" (in Funnel Display, with "reader" muted) and the hub's name in a read-only well. A `title` (and `icon`) replaces the lockup, and the well goes. At the right end are Search and the Contents key (Ctrl B), then the window keys. In a narrow window the kit's bar fit folds the well first, then shows the keys as icons. The mark loads from `marks/malachite/` beside the page; a script that draws the reader on another site's page (Malachite's `<malachite-reader>` element) calls `setMarkBase(url)` to load it from beside itself. |
| `ReaderContents` | The contents tree: Introduction (the start note), the chapters with their carets, the page shown tinted, and Other pages under a rule. |
| `ReaderPage`, `PrevNext` | The page frame: the crumbs and the "read only" tag, the note, previous and next, and the foot with the path and "page 9 of 17" (or "not in the contents"). `foot={false}` leaves the foot out (a page in F1's docs panel). |
| `OnThisPage`, `useActiveHeading` | The page's headings. The one being read is in ink, and a click scrolls the page to its heading. |
| `DocsPanel`, `DocsKey` | F1's docs panel and the Docs key (below). |
| `GuidesKey`, `VersionKey`, `GuideMark` | The docs site's guides (the lockup, a plain `PickKey`) and version key, and a guide's mark (below). |
| `UnreleasedBanner` | A next build's line under the bar (below). |
| `ReaderSearch` | Search across guides (below). |
| `readerModel.ts` | The pure half: `readingOrder`, `placeOf` (previous, next, crumbs, place), `openFor`, `lockupOf`, `activeHeading`, `pageWords`, `docsFoot`, the widths, the margin presets (`READER_MARGINS`, `normalizeReaderMargin`, `readerMarginStyle`), and the docs site's `versionOf`, `unreleasedOf`, `guideName` and `guideSearch`. |

## The docs site: guides, versions and search across guides

On paperboatlab.org every app's docs are a hub's site export read in the reader, framed by the reader's own bar (the
approved mockup `malachite-reader-docs-3fa5`, option B; paperboat-ui#330). The export gives the reader `docs`, and the
bar gains the guides and the version:

```tsx
<Reader
  …
  title="Simplicial" icon="assets/simplicial.png"   // reader.toml's: the guide's own lockup
  docs={{
    guides,                     // [{ id: "simplicial", name: "Simplicial", version: "0.4.0" }, …]: every guide, in order
    guide: "simplicial",        // the one shown
    onGuide: (id) => go(id),    // the app goes to that guide's start page, in its version
    versions,                   // [{ id: "next", unreleased: true }, { id: "0.4.0", note: "newest" }, { id: "0.3.1", note: "older site" }, …]
    version: "next",            // the one shown
    onVersion: (id) => go(id),  // the same page in that version (its start page when it has no such page)
    more: [{ id: "site", label: "paperboatlab.org", run: home }],  // under the guides, after a rule
  }}
/>
```

- **One dropdown control, `PickKey`** (`@paperboatlab/ui`, `src/controls/PickKey.tsx`): a key showing the one chosen
  and a chevron, opening the kit's Menu with each item's mark, its name and a side note at the right (a guide's
  version, a version's "newest"), the chosen one checked. It is for this kind of choice: moving somewhere among a few
  named things. A form's value is `Select`'s.
- **The guides** are the lockup itself: with `docs.guides` and `onGuide`, the guide's mark and name open the guides'
  menu (`GuidesKey`, a plain `PickKey`), each guide with its mark (`GuideMark`: its app's, its own `icon`, else
  Paperboat's) and the version it links to. `more` ends the menu.
- **The version key** (`VersionKey`) follows the lockup, in mono: the version read, opening "Simplicial docs": next
  (`unreleased`, its note in the accent's text), the releases newest first, and older sites, with a line saying what an
  older site is when one is listed. The page's foot names the version too: "0.4.0 · page 13 of 24".
- **The Unreleased line** (`UnreleasedBanner`): when the version shown is `unreleased`, a line under the bar says
  "Unreleased. These docs follow Simplicial's main branch, ahead of its next release.", with a key to the released docs
  (the first version that isn't unreleased). It is drawn on the token of the line an opened example shows when it
  offers Copy to workspace (`ExampleBanner`'s `.example-banner`: the raised surface, line, radius and type, the key at
  the right), not a colour of its own. A bare page (`bar={false}`) shows it too.
- Either half may be left out. A release's own docs (F1, offline) give their version alone, or nothing.

**Search across guides** (`ReaderSearch`) is the kit's Search as one list: this guide's results first, in their groups
("Simplicial · Pages", "· Headings", "· In the text"), then each other guide's, grouped by guide in the guides' order,
each group's head with the guide's mark and version. The scopes are the kit's own (All guides, This guide; Tab steps);
This guide leaves the others out. The app gives this guide's pages and headings (`items`, matched as typed), the pages
whose text holds what is typed (`inText`), and other guides' results (`others`, from the site's merged `search.json`,
stage 11.9). Without `others` it is this guide's search alone, with no scopes.

```tsx
{searching && (
  <ReaderSearch docs={docs} name="Simplicial" items={items} inText={inText} others={others}
    onClose={() => setSearching(false)} />
)}
```

It stands on two things the kit's `Search` gained: `grouped` (the groups keep their order and their heads while
typing, the best match first in each) and a group head's `groupGlyph` and `groupMeta`; `extra` is given the scope.

## F1's docs panel

An app whose docs are a Malachite hub shows them beside its work: F1 opens the docs panel at the page of what has the
focus (the approved mockup's section 7 B). The app says where its docs export is, and the kit does the rest:

```tsx
import { DocsKey, DocsPanel } from "@paperboatlab/ui/reader";

export const { f1Key, panel } = appDocs({ app: "simplicial", ids, messages, reader: "/docs/" });

<header className="bar">… <DocsKey panel={panel} /></header>
<div className="row"><div className="bay">…</div><DocsPanel panel={panel} /></div>
```

- **The panel** (`DocsPanel`) is a side panel at the window's right, 420 px. Its head says "Docs" and the guide's name,
  with Open in reader (`window.open` of the page in the whole reader, named "Malachite reader": a Paperboat window) and
  the hide key. In it is the export's page with `?embed&bare` in a frame, and its foot says the note's path and "page 9
  of 17". The app lays it out as its other side panels: in the frame beside the bay.
- **The Docs key** (`DocsKey`, in the bar, `layout-sidebar-right`, F1) shows and hides it, pressed while it shows.
- **F1** (`appDocs`' `f1`, `helpAtFocus`): the help id with the focus is looked up in the export's `reader/help.json`
  ([export.md](export.md)), and the panel opens at its page and heading. An id with no page there, or an export
  without `help.json`, opens the docs' page on paperboatlab.org, as an app without `reader` does. With no id at the
  focus, F1 shows or hides the panel.
- **What the export's page does in it.** `?embed&bare` draws the page frame without the reader's bar, contents, On this
  page or foot (the panel's own head and foot say where it is), and on every page it shows it posts
  `{ type: "malachite-reader:page", page }` (`READER_PAGE`) to the window around it, so the panel's foot follows a link
  followed inside. Showing a page again after F1 sends the frame to it; a link followed inside only moves the foot.
- The panel's state is `panel` (`docsPanel(reader)`, `help/docsPanelModel.ts`): `show(place)`, `hide()`, `toggle()`,
  `place(id)`, `contents()`. `reader` is the export's URL, or `{ base, load, url }` to read its files and address its
  pages another way (the demo).

`npm run demo`, then `demo/docs.html`, shows it in a window on a fixture
export (`test/fixtures/docsExport.ts`): F1 on the lag block, on the canvas, and on the Scope, which no note documents.

## The margins

The note column's measure is a preset (paperboat-ui#348; the approved mockup `malachite-m6-m7`): `Zen` (a narrow,
calm column, 580 px), `Normal` (today's column, 760 px) and `Fill` (the column takes the pane). The gutter beside the
column is 24 px on the desktop web docs — smaller than the editor's — and a page of 520 px or less has an 8 px floor
beside the text, so a phone shows practically no margin.

```tsx
import { Reader, type ReaderMargin } from "@paperboatlab/ui/reader";

<Reader margin="zen" {...props} />
```

- `margin` takes `"zen" | "normal" | "fill"` and defaults to `"normal"`. The reader's root takes the column's width
  and the gutter as CSS custom properties (`--reader-doc-max`, `--reader-doc-pad-x`); the stylesheet reads them.
- `READER_MARGINS` is the one list of presets (their value, their word and their width), `normalizeReaderMargin(value)`
  the one that reads a value from a file (anything else is the default), and `readerMarginStyle(margin)` the style a
  margin gives the root. They are the shared source of the `malachite.margin` setting, so the app's Settings and the
  reader cannot drift apart.

## The narrow fit

The note keeps Malachite's 360 px (the kit's `usePanelFit`). When the window has no room for the contents (272 px)
beside the note, the contents fold to their slim bar. A click on the slim bar, the Contents key or Ctrl B lays the
contents over the page. Choosing a page there, Esc, a click on the page or Ctrl B again folds them again. On this page
(208 px) goes first: it is drawn only while the window has room for it beside the open contents and the note. At 480 px
only the slim bar and the note are left, and the bar shows its icons only.

## Styles

`src/reader/reader.css` is part of `ui.css` and uses tokens only. The note's own styles (Funnel Display headings, math,
tables, embeds) belong to Malachite's renderer, not to the kit. The kit lays out the note's column (`.pb-reader-doc`, up
to the margin's width, 760 px by default) and goes to one column of previous and next on a page narrower than 520 px,
where the text keeps an 8 px floor beside it.
