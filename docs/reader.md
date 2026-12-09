# The reader's parts

`@paperboatlab/ui/reader` draws Malachite reader: a hub read as a book, with nothing to edit and no cell to run. Read
mode (Ctrl K › Open in reader), the site export and its `<malachite-reader>` embed, and F1's docs panel all show this
frame. The kit only draws it. Malachite builds the contents from the hub's toctree blocks, renders the notes and loads
the pages (malachite#276, stages 1, 2 and 5).

The design is the approved mockup `malachite-reader-4ed7` in the design documents hub (`Malachite/Malachite reader.md`),
and [ui-example.html](../ui-example.html) draws it in its Reader section. `npm run demo`, then `demo/reader.html`, shows
it on the mockup's guide (`?theme=dark`, `?bar=hub`, `?other=hidden`, `?page=glossary`).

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
  site's page, where two readers may sit side by side and the page has keys of its own.

## The parts

Each part can also be used on its own:

| Part | What it draws |
| --- | --- |
| `ReaderBar`, `ReaderLockup` | The bar. By default it shows Malachite's mark and "Malachite reader" (in Funnel Display, with "reader" muted) and the hub's name in a read-only well. A `title` (and `icon`) replaces the lockup, and the well goes. At the right end are Search and the Contents key (Ctrl B), then the window keys. In a narrow window the kit's bar fit folds the well first, then shows the keys as icons. The mark loads from `marks/malachite/` beside the page; a script that draws the reader on another site's page (Malachite's `<malachite-reader>` element) calls `setMarkBase(url)` to load it from beside itself. |
| `ReaderContents` | The contents tree: Introduction (the start note), the chapters with their carets, the page shown tinted, and Other pages under a rule. |
| `ReaderPage`, `PrevNext` | The page frame: the crumbs and the "read only" tag, the note, previous and next, and the foot with the path and "page 9 of 17" (or "not in the contents"). `foot={false}` leaves the foot out (a page in F1's docs panel). |
| `OnThisPage`, `useActiveHeading` | The page's headings. The one being read is in ink, and a click scrolls the page to its heading. |
| `DocsPanel`, `DocsKey` | F1's docs panel and the Docs key (below). |
| `readerModel.ts` | The pure half: `readingOrder`, `placeOf` (previous, next, crumbs, place), `openFor`, `lockupOf`, `activeHeading`, `pageWords`, `docsFoot`, and the widths. |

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

## The narrow fit

The note keeps Malachite's 360 px (the kit's `usePanelFit`). When the window has no room for the contents (272 px)
beside the note, the contents fold to their slim bar. A click on the slim bar, the Contents key or Ctrl B lays the
contents over the page. Choosing a page there, Esc, a click on the page or Ctrl B again folds them again. On this page
(208 px) goes first: it is drawn only while the window has room for it beside the open contents and the note. At 480 px
only the slim bar and the note are left, and the bar shows its icons only.

## Styles

`src/reader/reader.css` is part of `ui.css` and uses tokens only. The note's own styles (Funnel Display headings, math,
tables, embeds) belong to Malachite's renderer, not to the kit. The kit lays out the note's column (`.pb-reader-doc`, up
to 760 px wide) and goes to one column of previous and next on a page narrower than 520 px.
