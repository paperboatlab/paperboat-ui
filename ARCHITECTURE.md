# Architecture

A map of `@paperboatlab/ui` for a new contributor: what each folder and file group owns, how the pieces connect, and
where to make the common changes. Every source file starts with a comment that says what it is; read that next.

## Folders

| Path | What it holds |
| --- | --- |
| `src/` | The kit. At the top, only what a subpath points at: `index.ts`, the CSS, the Node server modules, and `glyphs.ts`, `palette.ts`, `flowfile.ts`. |
| `src/<group>/` | The base: the shared components and their pure logic, a folder a subject (table below), all listed by `src/index.ts`. |
| `src/<area>/` | One area per folder, each published as its own subpath (table below), with an `index.ts` that lists its exports. |
| `src/fonts/`, `src/marks/` | Font files, and each app's mark (`marks/<app>/`: the fold frames, `rest.webp`, `icon.png`). |
| `test/` | `node --test` files. Flat for the base; `canvas/`, `editor/`, `pbr/`, `plot/` and `stage/` mirror their folders. `fixtures/pbr/` is a copy of paperboat's pbr conformance fixtures, with the paperboat commit they came from in its `PIN` (CI checks the copy). |
| `demo/` | Pages that draw the components in light and dark: one `.html` with one `.tsx` each, built by `npm run demo` into `demo/out/` (and the marks into `demo/marks/`, beside the pages, where AppMark looks for them as in an app). |
| `scripts/` | Generators and CI checks; [scripts/README.md](scripts/README.md) says what each does and when to run it. |
| `docs/` | [export.md](docs/export.md): what every app exports for its docs; `export/`: the kit's own export (generated). [using.md](docs/using.md): wiring the kit into an app. [reader.md](docs/reader.md): Malachite reader's parts. |
| `ui-example.html` | Every token, pattern and component drawn from `src/tokens.css`. Generated outside this repository (see "Where to change"). |

## Subpaths

What an app imports. `package.json`'s `exports` is the source of truth; the source is TypeScript, shipped as is (no
build step), except the Node-only modules, `qr.js` and `hub/*Words.js`, which Node runs too: plain JavaScript with a
`.d.ts` beside them.

| Import | Source | What |
| --- | --- | --- |
| `@paperboatlab/ui` | `src/index.ts` | The shared components and helpers of the base folders (below). |
| `/tokens.css`, `/ui.css` | `src/` | The design tokens, and the components' styles (`ui.css` imports the area styles). |
| `/fonts/*`, `/marks/*` | `src/fonts/`, `src/marks/` | Font files and app marks, by path. |
| `/canvas` | `src/canvas/` | The node canvas on React Flow: the wires and their editing (`useCanvasWires`, `WireEdge`), wire routing, graph layout, ports, snapping, clipboard, undo, block faces, other people's pointers and selections, the two keys an empty canvas names. |
| `/flowpreview` | `src/canvas/preview.ts` | A flow drawn read-only, without React Flow; `flowPreviewSvg` draws it as one SVG without a DOM (Node). A caller with a block catalogue gives each block its own ports (`ports`), so a block alone shows them (a toolkit's block pages). |
| `/flowfile` | `src/flowfile.ts` | The shapes of Simplicial's flow (`.psf`) and subsystem (`.pss`) files, and their parsers. |
| `/editor` | `src/editor/` | The CodeMirror editor: languages (`lang/`), themes (`themes/`), tabs, settings pane, per-file undo, a file's own line endings (`lineEndings.ts`), read-only (`readOnly.ts`: Vim's and Helix's keys move and select, the edits are stopped with a hint), and the optional cursor mode bridge (`cursorMode.ts`: drives `CursorIndicator` from Vim/Helix modes and caret coords). |
| `/editor/peers` | `src/editor/peers.ts`, `peersModel.ts`, `peers.css` | Others in a live text: their carets, selections, pointers and names over a CodeMirror view (`peerLayer`). It needs `@paperboatlab/collab`, an optional peer of the kit, so it is its own entry and not in `/editor`. |
| `/files` | `src/files/` | The file tree and file rail (deep folders, compact folders, the open folders kept), the Files head (`FilesPanel`: New file, New folder and ⋯, `filesHead.ts`), file types and icons, a folder's emoji and its picker (`emoji.ts`, the kit's set), undo in Files, the trash list. |
| `/workspace` | `src/workspace/` | The one-file workflow: Start page, File menu, workspace well, settings file, the app's server connection, `ServerGone`. |
| `/preview` | `src/preview/` | The floating preview of another app's file, for an app that isn't made to show text: `useFilePreview` (the click's way, the window's keys and focus), the window and what it shows, `OpenInKey`; its rules in `filePreviewModel.ts`. |
| `/morph` | `src/workspace/morph.ts` | Opening a file another app owns, or a `.pbr` in the app that wrote it (`resultsOwner`): this window becomes that app. |
| `/hub` | `src/hub/` | A page's own hub window, the Settings pane (`HubSettings`), the open hub as an app's Settings › Hub (`OpenHubSettings`), the hub picker, the Hub Overview cards (`HubOverview`, `HubFileTypes`, `HubRecentModifications`), and the top-bar Hub pill (`HubButton`). For a hub on a server: the groups of a Hubs window (`HubList`), the People tab (`HubPeopleTab`), **Invite…** and its window (`HubInvite`), and the one client that asks the hub (`hubPeople`, held up to date by `useHubPeople`), and what somebody reads who the host took out (`HubGone`, `hubGoneWords`). |
| `/packages` | `src/packages/` | The package panel and window, the Packages page's parts, what a file needs, Make a package. |
| `/toolkits` | `src/toolkits/` | Toolkits and their blocks, as lists and cards. |
| `/webparts` | `src/webparts/index.ts` | Loads the UI that installed toolkits bring into an app's page. |
| `/webparts/build` | `src/webparts/build.js` | Node only: the build half of web parts (shared modules and the import map). |
| `/plot` | `src/plot/` | Plots (`Plot2D`, `ResultsPlot`, heat maps, scatter, sparkline), colour maps, ticks, the Board's instruments. `core/`: what the plots share, under Plot2D and `ResultsPlot` and the Scope (`scope/`, its component since stage 7, paperboat-ui#307): `thin.ts` (min and max per pixel, from a pyramid built once per signal and grown as a live run appends), `pointer.ts` (drag to pan or move a cursor, the wheel, a click to pin), `keys.ts` (Z, C, G, A or Home, Escape), `link.ts` (linked x), `interact.ts` (pan and zoom ranges, box zoom, the cursors, the crosshair, a value at a cursor; a y scale's range and lanes are `src/scope/interact.ts`); `resultsplot/`: `ResultsPlot`'s parts (`traces.ts`: a results file's signals, each on its own time base, or a live source's, refreshed as it grows, or those of a file the pbr service holds, a long table's thinned by the service and made fine over what is shown; `live.ts`: a live plot's window, tracking, squishing or triggered, and its status; `model.ts`: the view, axes, compare, picker, x–y and fft, pure; `units.ts`: display units; `draw.ts`: the paths and what it draws over uPlot, lanes too; `screen.ts`: the plot as an instrument's screen, the Scope's; `follow.ts`: a file the service is writing, drawn as the live source that follows it; `thinned.ts`: the traces the service thins, made fine and read out; `difference.ts`: two files' difference as the service gives it; `ResultsBar`, `ResultsLegend`, `ResultsPicker`); `ResultsExport.tsx`: its ⋯ › Export and Import, saved through `usePickSave`; `SaveResults.tsx`: the Save results dialog over an app's kept runs; `EditedChip.tsx`: the chip of a results file whose data was edited, with its marks and Undo; `playback.ts`: a finished run played back, its frame clock and what the playhead does at the end. |
| `/board` | `src/board/` | The Board: a grid of equal cells, one card a thing the app puts on it, sizes and kept places, Arrange, tabs, removable cards, a drop target. Its layout is plain data in and out (`layout.ts`). And a folder's Boards in an app's window: `useFolderBoards` (which Board is on view, the drag out of the app's panel, `useBoardDrag.ts`, the pins, each Undo) and `FolderBoard`, on the app's own server (`BoardStore`, `boardStore.ts`; `textBoards` for one that only keeps texts). Their changes and the Board as its file keeps it are pure (`folderBoardModel.ts`); `useBoards.ts` sends each change with its revision and makes it again on a newer Board. What a card is, shows and keeps is the app's. |
| `/board/file` | `src/board/boardFile.js` | No React, for a page and a Node server alike: a Board as the TOML file it is kept in (`boardFiles`, with an app's own card fields), what must hold for it to be one, its file's name. An app whose server isn't Node reads and writes the text in its page. |
| `/scope` | `src/plot/scope/` | The Scope, the live study instrument (also re-exported from `/plot`). Its sample and range maths stay in `src/scope/` (`math.ts`, `interact.ts`), plain numbers that `plot` imports. |
| `/stage` | `src/stage/` | The 3D stage on three.js: scene entities, view cube, axes, floor grid. An entity may name a mesh file: `scene/fileMeshes.ts` draws it, one geometry for all that name it. `MeshView`: one mesh file to look at, in a page that scrolls. `mesh/`: mesh files (STL, OBJ, PLY, GLB, glTF) as triangles, by three.js's own loaders: `meshFiles.ts` (the page's side: an app gives the bytes), `worker.ts` and `readMesh.ts` (the reader, in a file of its own), `check.ts` (what a file claims against what it holds, before a loader sees it) and `names.ts` (the files a mesh file names). |
| `/stage/beside` | `src/stage/mesh/beside.ts` | No React and no three.js: the files a mesh file needs beside it (materials, pictures, a `.bin`), for an app's server or build that puts a mesh into an export. |
| `/stage/build` | `src/stage/build.js` | Node only: makes `mesh-worker.js`, the reader, which an app that shows mesh files puts beside its page. |
| `/graph` | `src/graph/` | The note graph on a canvas, laid out by a force or as a tree from one note. |
| `/media` | `src/media/` | The video and sound player, and the image editor (crop, rotate). |
| `/reader` | `src/reader/` | Malachite reader's frame and parts: the bar's lockup, the contents, On this page, the page frame, previous and next, the narrow fit; the docs site's guides and version keys, the Unreleased line and search across guides; F1's docs window and the reader's form in it ([docs/reader.md](docs/reader.md)). |
| `/pbr`, `/pbr/node` | `src/pbr/` | No React: the Paperboat container (`.pbr`, paperboat's `docs/pbr/container.md`). `/pbr` is what a page takes (the client of the pbr service and the text forms of values) and `/pbr/node` (`node.ts`) the whole library, reader and writer too, for Node tools with no paperboatd; `test/pbr/pageBundle.test.ts` holds that a page's bundle carries no reader or writer. In it: the canonical number spelling, the CSV dialect read row by row, the manifest read by smol-toml and written by its own canonical writer, SHA-256 in chunks; `readPbr` (and `pbrHead`: only the kind and the app that wrote it, for a file's icon and app), the zip (Zip64, stored and deflated) or the folder form from a `Blob`, a URL by Range or a folder's listing, each part read as a stream or row by row with its hash checked; `PbrWriter` (the folder form into a store while it runs, then the canonical manifest and the zip as a stream) and `rewritePbr` (every part and key it doesn't change kept as it was); held to the conformance fixtures in `test/fixtures/pbr/`. `client.ts` is `pbrClient`, the client of paperboatd's pbr service (paperboat's `docs/pbr/api.md`), every route through the app server's `pbrRelay`: `frames.ts` its columns frames, `answers.ts` its shapes; held to the API cases against a fake service (`test/pbr/client.test.ts`). |
| `/results` | `src/results/` | No React: the results kind on `/pbr` (paperboat's `docs/pbr/results.md`), what a page takes of it from `/results` and the files' reader and writer from `/pbr/node`: `readResults` (tables row by row or whole, events, parameters, log, what it doesn't know counted), `ResultsWriter`, and `LiveResults` (`resultsLive.ts`: a running simulation's results with a reader's shape, fed by `append` and `event`, cut at a replay's playhead), and `openResults` and `createResults` (`resultsRemote.ts`: a results file read and written through the pbr service, by `pbrClient`, in a reader's and a writer's shape; `resultsFollow.ts`: a file being written, followed as a live source); the kind's layout and words in `resultsLayout.ts`. Import and export (stage 8): `csv.ts` (`signalsCsv`) and `csvImport.ts` (`csvResults`), `mat.ts` (`resultsMat`, a MATLAB v7 writer) and `dsres.ts` (`dsresResults`, OpenModelica's and Dymola's dsres read), `resultsShape.ts` (what a `[results]` section describes, shared by every reader), `resultsExport.ts` (`resultsSubset`, through `rewritePbr`), `svg.ts` (`resultsSvg`, the plot as an SVG with no DOM: the static form and the plot's picture; `resultsFigure` and `figureSvg`, the two steps of it). [docs/using.md](docs/using.md#results-files-pbr) |
| `/modelica`, `/modelica/words` | `src/modelica/` | No React: what a Modelica class says of a part, read from omc's answers (a part's settings `dialog.ts`, the answers as data `parse.ts`, the library's parts `parts.ts`), and the language's reserved words (`words.js`, also on their own: plain JavaScript, for a Node program too). |
| `/diff` | `src/diff/` | The shared diff viewer (paperboat-ui#349): `DiffView` takes two texts or rows an app made, and draws them Unified or Split with line numbers, the counts, and long runs of unchanged lines folded into a band that opens where it stands; no app's words in it. Its pure half `diffModel.ts` (`diffLines` on `@codemirror/merge`'s `Chunk.build`, `diffStats`, `splitRows`, `collapseSame`) has no React. The teal add and amber remove roles are in `tokens.css`. |
| `/annotate` | `src/annotate/` | The marks drawn over a screenshot, and Screenshot and annotate: capture, the annotate window, Save with a scene. |
| `/annotate/core` | `src/annotate/core.ts` | No React, Node-safe: the scene format, anchors, placing marks and the scene runner Shots calls in the page. |
| `/versions` | `src/offers/versions.ts` | No React: `compareVersions` (SemVer's order, a nightly above its betas) and `newerRelease`, for a plain Node test or server as much as a page. |
| `/app-packages` | `src/packages/appPackages.ts` | No React: `appPackageName`, the owner's names for what a package brings to the apps ("Julix: Julia packages"), for the Launcher's page and the terminal UI. |
| `/glyphs`, `/palette` | `src/glyphs.ts`, `src/palette.ts` | No React: the spinner as a font, and the tokens as hex, for the terminal UI. |
| `/qr` | `src/qr.js` | No React: a text as a QR code, for a page (`qrSvg`) and a terminal (`qrBlocks`, half blocks). |
| `/gone-words` | `src/hub/goneWords.js` | No React: the two sentences for somebody the host took out (`hubGoneWords`), for a server's page; `/hub` gives them to a page. |
| `/guide-pages` | `src/guide-pages.js` | Node only, for an app's build: the pages of its docs folder (title, first sentence, headings), written into the page for Ctrl K's guide rows (`help/guideItems.ts`) |
| `/docs-site` | `src/docs-site.js` | Node only, for an app's build: its docs folder exported beside its page, for F1's window (`docsSite`), by the one released Malachite named there for every app (`READER`) |
| `/docs-offline` | `src/docs-offline.js` | Node only, for an app's CI: the check that its docs export reads with no connection (`docsOffline`): nothing loads from another host, and the reader, in Chrome through the app's playwright-core, goes to the pages and headings the app names. |
| `/export`, `/export/files` | `src/export/docs.ts`, `src/export/files.js` | Builds and writes an app's docs export ([docs/export.md](docs/export.md)). |
| `/messages-server` | `src/messages-server.js` | A message catalogue's lookups, for a page and a Node server alike. |
| `/trash-server`, `/write-server`, `/boards-server`, `/app-server`, `/sign-in-server` | `src/trash-server.js`, `src/write-server.js`, `src/boards-server.js`, `src/app-server.js`, `src/sign-in-server.js` | Node only, for the apps' servers: the trash and disk checks; a file saved whole, never over a read-only one, and what a server reads or changes kept in its folder; a folder's Boards on disk (`Boards`: gathered writes, revisions, pinned copies, a watch); the server hello, `reveal`, `writeShots`, `servePage` (a web page at `/page/<path>` for the browser), `hubAt` (the hub a folder is by its own hub.toml: a hub, none, or one that can't be read), `isTrustedHub` (whether the user trusts the open hub, read from Paperboat's list), `ownUserOnly` (a server answers its own user's programs only, by whose each connection is) and `pbrRelay` (its pages' `/__paperboat/pbr/` requests to the pbr service, on the open folder only, paperboatd started when it isn't there) with `withPbrFolder` (the same service on another folder, for one thing the server itself does there, closed after it); and the self-contained Paperboat Launcher developer-code sign-in page (`renderSignInPage`, `renderSignInTemplate`, `renderSignInStatusPage`, `sendSignInPage`, `sendSignInStatusPage`, `signInHeaders`). |
| `/join-server` | `src/join-server.js` | Node only: the self-contained page a link to a shared hub opens (`sendJoinPage`, `renderJoinPage`, `joinHeaders`, `JOIN_PATH`). One page for every code, which reads the code after the `#` itself and asks its own host. |

## The base, by folder

The shared components and helpers that every area builds on, a folder a subject. A component `Name.tsx` draws; its
pure half (rules, geometry, words; tested without a browser) is `nameModel.ts` beside it, in every folder. No two
modules' names differ only by case or one letter.

| Folder | What | Files |
| --- | --- | --- |
| `theme/` | Styles and theme | `theme.tsx`, `themeTransition.ts` and `themeTransition.css`, `scale.ts`, `drawTokens.ts` (the tokens read for drawing on a `<canvas>`), `parts.css` (the shared components' styles). `tokens.css` and `ui.css` stay at the top of `src/` (subpaths) |
| `icons/` | Icons, marks, motion | `Icon.tsx`, `iconSet.ts` (generated: every icon), `fileTypes.ts` (a file's icon by its type; a `.pbr`'s by its manifest's kind), `FileIcon.tsx` (that icon in its type's tone), `AppMark.tsx`, `fold.ts`, `marks.ts` (generated), `Splash.tsx`, `Spinner.tsx`. `glyphs.ts` and `palette.ts` stay at the top (subpaths) |
| `controls/` | Controls | `Key.tsx`, `Pill.tsx`, `controls.tsx` (segmented, tabs, switch), `Slider.tsx` (a value between two ends with a word each), `DraftKeys.tsx` (Download copy and recovery of a live file, over `download.ts`), `Select.tsx`, `PickKey.tsx` (a key that picks among named things with marks and side notes: guides, versions), `customValue.ts`, `typeAhead.ts`, `NumberField.tsx`, `NameTags.tsx` (a head's name with its tags in a hint), `ChoiceList.tsx`, `ItemList.tsx` / `itemListModel.ts` (a list of items the user chooses and orders, over `ui.css`'s item rows; its drag is `itemDrag.ts`), `gripDrag.ts` (a row dragged by its grip to any place among rows that hold rows: Malachite's algorithms; the gesture of both drags is `dragGesture.ts`), `PictureCard.tsx` / `pictureCardModel.ts` / `pictureCard.css` (the small card in a panel for a thing with a picture, and a group's head: Julix's figures, Articula's runs) |
| `layout/` | Window frame and layout | `Rail.tsx`, `PageRail.tsx`, `Panel.tsx`, `mainView.ts`, `Split.tsx` / `splitModel.ts` / `split.css`, `PanelsKey.tsx`, `panelFit.ts`, `focusMode.ts`, `panelShown.ts`, `ToolBar.tsx`, `WindowKeys.tsx` |
| `menus/` | The bar and its menus | `MenuBar.tsx`, `barFit.ts`, `tips.ts`, `Menu.tsx` (one menu), `SplitKey.tsx`, `holdKeys.ts` |
| `dialogs/` | Floating surfaces | `Popover.tsx`, `inWindow.ts` (a menu at the pointer, a submenu or one under its title, kept inside the window), `CursorIndicator.tsx` / `cursorIndicatorModel.ts` (caret mode indicator), `FormatBar.tsx` (selection formatting toolbar), `dismissModel.ts` / `dismiss.tsx`, `Dialog.tsx`, `AskDialog.tsx`, `giveWay.ts` (what floats over the page stays clear of the toasts) |
| `commands/` | Commands and search | `commands.ts` (the command list, keys, Ctrl K examples), `commandWords.ts` (the kit's commands' other words and sentences, by id, and `oneRowPerId`, which adds an app's own table), `commandItems.ts` (commands as rows of the search, what an empty Ctrl K starts with, and the line under an example's row), `listItems.ts` (rows from Paperboat's list: other apps, their examples and what is not installed), `usePaperboatList.ts` (the list in a page, read again when Paperboat says it changed) and `usePaperboatRows.ts` (both for a page, with the window that installs), `keys.ts` (`describe`: a key as the machine shows it, ⌘ and Option on a Mac; every key label goes through it), `Search.tsx`, `searchEngine.ts` (the search itself: the index over rows, the match in seven steps and the order; no React, and it knows no app) with `sharedWords.ts` (words that mean the same in every app), `searchList.ts` (the search box's items through it), `panel.ts` (what the panel lists under which heading, Enter's word and the line of help), `used.ts` (what was chosen lately, kept in this browser for each app), `rank.ts` |
| `settings/` | Settings and storage | `settingsSchema.ts` (every setting, declared once), `editorChoices.ts` (the editor's sizes, fonts and keys), `Settings.tsx`, `settingItems.ts` (Ctrl K's row for each setting), `toml.ts`, `storage.ts` |
| `feedback/` | Toasts and messages | `Toasts.tsx` / `toastModel.ts`, `Banner.tsx` (a line with keys, in the flow or over the window's foot), `catalogue.ts` (the kit's messages), `kitNews.ts` (what a part of the kit says with no app code: `useToasts` shows it), `Messages.tsx` / `messagesModel.ts` (compiler messages), `Console.tsx` |
| `help/` | Help and docs | `Help.tsx` / `helpModel.ts`, `HelpScope.tsx`, `docs.ts`, `guideHelp.ts` (the guides' pages in Help: the app's shipped `search.json` and the site's), `appDocs.ts`, `docsWindowModel.ts` (F1's docs window: its state, its place and the docs export's lookups), `guideItems.ts` (Ctrl K's row for each page of the app's guide), `About.tsx` / `aboutModel.ts` |
| `runtimes/` | Running code | `Dock.tsx`, `Notch.tsx` / `notchModel.ts`, `RuntimesKey.tsx`, `runtimes.ts`, `runtimesPeek.ts`, `engineNotices.ts` (what every app says of the container engine: paperboat's engine events as toasts, once; no React) and its hook `useEngineNotices.ts` (words in `feedback/engineMessages.ts`) |
| `values/` | Values and text | `ValueTable.tsx` / `valueTableModel.ts`, `VariableList.tsx`, `variables.ts` (and the `Variable` type), `matrix.ts`, `format.ts`, `math.ts`, `katexHtml.ts` |
| `people/` | Who is here | `PersonDisc.tsx` (a person's initial in a disc: here, away or lost), `personModel.ts` (the letters on it and the colour it takes) |
| `offers/` | What an app offers the user to open or install | `ExampleBanner.tsx`, `InstallOffer.tsx` (install a package, then do what it was chosen for; `useInstallOffer` for Ctrl K's rows) and on it `ExampleOffer.tsx`, `PackageOffer.tsx`, `versions.ts`, `WebPageBar.tsx` / `webPage.ts` |
| `transfer/` | Export and import | `Transfer.tsx` / `transferModel.ts` |
| `hooks/` | Hooks | `useLatest.ts` (a ref to this render's value, for a callback made once) |
| `widgets/` | A shared widget's public mark | `widgetMeta.ts` (`WidgetMeta`) |
| `src/` itself | Subpaths | `index.ts`, `tokens.css`, `ui.css`, `glyphs.ts`, `palette.ts`, `flowfile.ts`, `qr.js`; Node only: `trash-server.js`, `write-server.js`, `boards-server.js`, `app-server.js`, `sign-in-server.js`, `join-server.js`, `guide-pages.js`, `messages-server.js` (the server's and the page's), each with its `.d.ts`; and `page-look.js`, the look and the inlined fonts that the sign-in and join pages share |

## How the pieces connect

```mermaid
flowchart LR
  tokens["src/tokens.css"] --> styles["ui.css and area CSS"] --> page["an app's page"]
  kit["src/ components"] --> page
  page -- "loadWebParts" --> parts["toolkits' web parts"]
  server["an app's server"] -- "trash-server, write-server, boards-server, app-server, sign-in-server, messages-server" --> page
  gateway["the gateway"] -- "join-server" --> page
  app["the app's commands, menus, messages"] -- "export/docs.ts" --> json["docs/export/*.json"] --> site["docs on paperboatlab.org"]
  registry["icon registry"] -- "npm run icons" --> icons["src/icons/iconSet.ts"]
  marks["src/marks/"] -- "npm run marks" --> marksts["src/icons/marks.ts"]
```

- **Layers.** The base folders (`theme/` to `widgets/`, with `glyphs.ts`, `palette.ts` and `flowfile.ts`) hold keys,
  icons, menus, dialogs, toasts, the setting list, and the data they share (file icons, matrix text, the tokens for
  drawing). They import each other but no area folder; only `index.ts`, which lists the public names, and the Node
  server modules (`app-server.js` takes `annotate/shotRule.js`) do. Area folders build on the base
  and on each other in one direction, never in a loop: `plot` uses `scope`'s sample and range maths (and re-exports them), `stage`
  uses `plot`'s colour maps, `annotate` the canvas's wire routing, `canvas` the editor's undo states, `hub` and
  `workspace` the file tree, `workspace` the hub picker, and `export` the screenshot commands. What two areas both need
  goes down into the base (`settings/settingsSchema.ts`, `theme/drawTokens.ts`, `icons/fileTypes.ts`, `values/matrix.ts`), and inside a folder the
  pure file holds the types its component uses (`files/tree.ts`'s `FileEntry`), never the other way round.
- **Styles.** Components use semantic and component tokens from `tokens.css`, never a raw value. `data-app` on
  `<html>` picks the app's accent.
- **Pages and servers.** Everything an app's page imports is TypeScript the app bundles. The modules for a Node server
  are plain JavaScript, because Node does not strip types inside a package and the servers run unbundled.
- **Docs.** Each app's `npm run docs:export` calls `runDocsExport` with its own command list, menus and message
  catalogue; the kit's own export is in `docs/export/`. F1 and Learn more open a help id's page in the docs window,
  from the docs shipped beside the app's page. [docs/export.md](docs/export.md) has the file shapes.

## Where to change

| To change | Edit | Then |
| --- | --- | --- |
| A colour, size, space or other token | `src/tokens.css` (the one source) | `ui-example.html` is regenerated from it in the design documents repository |
| An icon | The icon registry (`icons.toml`) in the design documents repository | `npm run icons` (`REBRAND=<folder>` points at another checkout); never edit `src/icons/iconSet.ts` |
| An app's mark or idle fold | `src/marks/<app>/` | `npm run marks`; CI checks `src/icons/marks.ts` |
| A shared component | Its file in the base folder of its subject (above), its pure half beside it | Export it in `src/index.ts`; show it in a `demo/` page; test the pure half |
| A whole area (editor, canvas, plot…) | `src/<area>/` | Its `index.ts` lists what it exports |
| A new subpath | A folder with an `index.ts` | Add it to `package.json`'s `exports` and to the table above |
| A kit toast or error's words | `KIT_MESSAGES` in `src/feedback/catalogue.ts` | `npm run docs:export` |
| A part of the Scope (its channels as a live source, its legend's data, its colours, legend and readout, caption keys and menus, saves) | `src/plot/scope/`, a file a part (named in `Scope.tsx`'s header); `Scope.tsx` holds the state they share, and its screen is `ResultsPlot` in live mode (`screen`). A scope file imports only React, uPlot, its siblings, the plot's own files, the Scope's maths (`src/scope/`) and a few kit files (`test/plot/scopeParts.test.ts` lists them; `scope.test.ts` the same of `src/scope/`) | `test/plot/scopeBrowser.test.ts` drives it in Chromium; `SCOPE_PIXELS=<file>` hashes the canvas at each step; `scopeParts.test.ts` tests its source and window; `resultsLiveBrowser.test.ts` drives the demo's live Scope |
| A part of `SceneView` (its entities, plot layers, labels, camera, or picking) | `src/stage/scene/`, a file a part (named in `SceneView.tsx`'s header); `src/stage/SceneView.tsx` builds the scene and fills it | `test/stage/sceneView.test.ts` drives it in Chromium; `SCENE_PIXELS=<file>` hashes the frame at each step, to compare two builds. `test/stage/sceneParts.test.ts` tests picking and the camera's report |
| A part of `ResultsPlot` (its view, axes, compare, picker, units, bar, legend or drawing) | `src/plot/resultsplot/`, a file a part; `src/plot/ResultsPlot.tsx` holds the state they share and builds the uPlot | `test/plot/resultsModel.test.ts`, `resultsTraces.test.ts` and `resultsLive.test.ts` test the pure half; `resultsBrowser.test.ts` drives `demo/results.html` in Chromium, light and dark (`RESULTS_SHOTS=<dir>` saves a shot a step); `resultsLiveBrowser.test.ts` drives its live run (append, the window, freeze, trigger, a replay); `resultsBigBrowser.test.ts` times 50 million points; `resultsExportBrowser.test.ts` drives ⋯ › Export and Import (`test/pbr/resultsExport.test.ts`, `resultsImport.test.ts` and `resultsSvg.test.ts` the pure half: a MAT file read back by SciPy, the dsres fixtures, the golden SVGs in `test/fixtures/svg/`, `UPDATE_SVG=1` writes them). `test/fixtures/motorStep.ts` writes the run they draw, `motorLive.ts` the live one |
| A part of `Plot2D` (its axes, curves, legend, foot, pointer, or what it draws over uPlot) | `src/plot/plot2d/`; `src/plot/Plot2D.tsx` holds the state they share and builds the uPlot | `test/plot/plot2d.test.ts` drives it in Chromium; `PLOT2D_PIXELS=<file>` hashes the canvas at each step, to compare two builds |
| How a page knows its server stopped or was replaced, and its event stream | `src/workspace/server.ts`; what the user sees, `src/workspace/ServerGone.tsx` | `test/serverGone.test.ts` |
| What a page says of its unsaved files as its window closes (a browser's question, and the Launcher's by name, with Save) | `src/workspace/useUnsavedFiles.ts` | `test/unsavedFiles.test.ts` |
| Where the focus goes when a window, a popover or a menu closes | `src/dialogs/focusBack.ts` (the main view: `src/layout/mainView.ts`, a panel's too) | `test/focusBackBrowser.test.ts` on `test/focusBack.page.tsx` (`FOCUS_BACK_SHOTS=<dir>` saves screenshots) |
| The preview of another app's file (what it shows, where it sits, what closes it) | `src/preview/`; its head is `DialogHead` (`src/dialogs/Dialog.tsx`), its turn to close `useDismiss`'s `counts`, `over` and `under` | `test/filePreviewModel.test.ts`, and `test/filePreviewBrowser.test.ts` on `demo/preview.html` (`PREVIEW_SHOTS=<dir>` saves screenshots) |
| A setting every app shares | `SETTINGS` in `src/settings/settingsSchema.ts`; Settings pages in `src/settings/Settings.tsx` | `npm run docs:export` |
| The picture of a setting shown as cards (`view: "cards"`) | `src/settings/OpenArt.tsx` and `openArt.css`; a setting names its drawings in `art` in `settingsSchema.ts` | `test/otherAppsBrowser.test.ts` checks how long each drawing runs, and that none does with reduced motion |
| What a Board's file holds, or how a folder's Boards are kept | `src/board/boardFile.js`, `src/boards-server.js` (their types beside them); a card's own fields are the app's | `test/boardFile.test.ts`, `test/boardsServer.test.ts`, on the made-up apps of `test/boardApps.ts`. A file written before must read the same and be written the same |
| The Board an app shows in place of its work: dragging to it, a card's keys, its notes | `src/board/FolderBoard.tsx`, `useFolderBoards.ts` | `test/folderBoardModel.test.ts`, `test/boardStore.test.ts`, and `test/folderBoardBrowser.test.ts` on `demo/folderBoards.html`, two made-up apps (`FOLDER_BOARD_SHOTS=<dir>` saves screenshots) |
| A command or key every app gets | `src/commands/commands.ts`, the File menu in `src/workspace/workspaceModel.ts`, focus mode in `src/layout/focusMode.ts` | `npm run docs:export` |
| The docs export's shape | `src/export/docs.ts`, `src/export/files.js` | Update [docs/export.md](docs/export.md) and raise the schema number on a breaking change |
| The pbr conformance fixtures (newer ones from paperboat) | Never by hand: from a paperboat checkout, `scripts/pbr-fixtures.py pin <this repo>/test/fixtures/pbr <commit>` writes them and their `PIN` | `npm test`; CI's pin check fetches that commit and fails when the copy differs |
| The trash or disk checks | `src/trash-server.js` and `src/trash-server.d.ts` together | `test/trashServer.test.ts` |
| How a server saves a file | `src/write-server.js` and `src/write-server.d.ts` together | `test/writeServer.test.ts` |
| The developer-code sign-in page | `src/sign-in-server.js` and `src/sign-in-server.d.ts` together | `test/signInServer.test.ts` |
| People and Invitation of a hub on a server | `src/hub/`: what they say (`peopleModel.ts`), what is asked of the hub (`hubPeople.ts`), when (`useHubPeople.ts`), the windows (`People.tsx`, `Invitation.tsx`); what somebody taken out reads (`goneWords.js`, `HubGone.tsx`); the demo is `demo/hub.html?people` | `test/hubPeople.test.ts`, and `test/hubPeopleBrowser.test.ts` against the stand-in gateway of `test/hubStandIn.ts` (`KIT_SHOTS=<dir>` saves screenshots, light and dark) |
| The page a link to a shared hub opens | `src/join-server.js` and `src/join-server.d.ts` together; what it shares with the sign-in page in `src/page-look.js` | `test/joinServer.test.ts`, and `test/joinPageBrowser.test.ts` against the stand-in gateway of `test/hubStandIn.ts` (`KIT_SHOTS=<dir>` saves screenshots, light and dark) |

## Tests

`npm test` runs `node --test` over `test/`, with Node's own type stripping. A test file gets three minutes in all
(`--test-timeout`): one that hangs, or leaves a handle open after its tests, fails by name instead of holding CI. Pure
logic is tested directly; components render under jsdom. The browser tests (`*Browser.test.ts`, and a few others) open a
`*.page.tsx` in headless Chromium (found on the path, or `CHROME=<binary>`) through `test/browser.ts`, the one harness
they share: `openChromium` starts it and bundles the page, and its `ev`, `key`, `click`, `resize`, `settle` and `shot`
drive it. They skip when no Chromium is installed (`skip: NO_CHROMIUM`). `npm test` finds every `*.test.ts` under
`test/`, so a new folder of tests runs without a change to the script. CI runs them in two halves side by side
(`TEST_SHARD=1/2 npm test` is the first). `npm run typecheck` (and so `npm run check`)
covers `src/`, `test/`, `demo/` and `scripts/`; `test/css.d.ts` lets a test page or a demo import a stylesheet.
