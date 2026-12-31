# Using the kit in an app

What an app sets up once to use `@paperboatlab/ui`. What each component does and takes is in its file's opening
comment and on the demo pages (`npm run demo`); [ui-example.html](../ui-example.html) draws every token and pattern.
Read it before designing any app UI.

## Install and load the styles

The package is on GitHub Packages:

```sh
echo "@paperboatlab:registry=https://npm.pkg.github.com" >> .npmrc
npm install @paperboatlab/ui
```

Load the two stylesheets once, then import components:

```tsx
import "@paperboatlab/ui/tokens.css";
import "@paperboatlab/ui/ui.css";
import { Key, Rail, ThemePicker } from "@paperboatlab/ui";
```

The areas with heavier dependencies (`/canvas`, `/editor`, `/plot`, `/stage`, `/graph`, `/media`) are subpaths of their
own, so an app that does not import one does not bundle it. [ARCHITECTURE.md](../ARCHITECTURE.md#subpaths) lists them.

## The app's accent and themes

- Set `data-app` on `<html>` (`paperboat`, `simplicial`, `articula`, `julix` or `malachite`) for the app's accent.
- A part of a page shown in the other theme, whatever the page's (a light and a dark preview side by side), takes
  `.theme-light` or `.theme-dark` from `tokens.css`: every token that theme changes, at its value there, with the
  app's accent. Never copy a theme's tokens into an app.
- A selection on a node canvas is the kit's alone (`canvas.css`), the one look for every app: the marquee only while
  dragging, 1 px of `--accent-select`; no box round the selection once the drag ends; each picked block, frame or pill
  outlined with `--select-outline` set `--select-offset` off it; a picked wire the accent at 2 px, its arrow, handles
  (`.wire-bend`) and remove key (a `RemoveKey` in a `.wire-remove`) too. An app adds no selection rules of its own.
- A list with one item shown in detail (the Launcher's pages, a block library) uses `ui.css`'s `.item-list`,
  `.item-row`, `.item-mark`, `.detail-head` and `.detail-card`.
- A list whose items the user chooses, orders or acts on (an icon's layers, a picture's marks) uses `ItemList`: give it
  the items and the chosen ids, keep what `onChoose` says, and for an order that can change apply `onMove` with
  `moveItems(items, ids, to)`.
- A side panel that holds something else per tab of the main view takes `contents` (an id, a name, an icon, the head's
  extras and the body as `children`) and `content`, the id that is on; one `Panel`, so its width and whether it is open
  stay. A component inside asks `usePanelShown()` before it listens for window keys or draws on a timer (the kit's
  `useShortcuts`, `useCanvasHotkeys`, `useUndo`, live plots, 3D view and note graph already do). While the panel is
  closed, `ToolBar` in the main view (a positioned box) keeps its few most used tools within reach.

## Arrange

A flow with a direction is arranged by the kit: `arrangeOff(drawing)` from `/canvas` says where every block goes,
whether it faces left and which side each port is on, and `null` when the drawing already stands as well. The app gives
what it measured (`ArrangeDrawing`), then saves and draws the answer as one step of undo, and only if the drawing is
still the one it asked about. The work runs off the page in `arrange-worker.js`, which the app's build puts beside its
page with `arrangeWorker({ esbuild, outfile })` from `@paperboatlab/ui/canvas/build`; a page without it arranges in
place, and the window stands still meanwhile. A port that may move does so only while the number of blocks that have
one, times all blocks and wires, is at most 4,000; a larger flow keeps its ports and is arranged all the same.

A network without a direction, a Modelica diagram say, only gets room: `arrangeRoom(drawing)` answers every part's
place, the line of every wire that had one and the points of what else is drawn, or `null` when no part stands on
another. What is drawn small, a label's box or an arrow's head, moves as it is; what reaches further stretches with the
drawing. A mark given `text: true` is a label: it goes where the drawn shape it stands by goes, the nearest within
40 px. No part is turned. A line that comes back as its two ends has lost its corners to the router; all else a wire
carries is the app's to keep. It is quick enough to run in the page.

## A long list in the search

`Search` indexes its items once its box is drawn. A long list is indexed in slices behind the box, which takes each key
meanwhile; the results show once it is done. An app that has such a list before its search opens (a library's thousands
of parts) can give it ahead, the items the search will get, each time they change:

```tsx
useEffect(() => indexAhead(items), [items]);
```

The search then opens ready. 10,000 rows cost about 150 ms of the processor, in slices of 8 ms, and 13 MB.

## Server code

Six modules are for an app's Node server or build, never a page. They are plain JavaScript with types beside them,
because Node does not strip types inside a package and the servers run without a bundle. An app that ships them in its
tarball without the rest of the kit copies what they import too (each with its `.d.ts`): `app-server.js` imports
`annotate/shotRule.js`, the screenshot Save rule it shares with the page, and `write-server.js`.

- `@paperboatlab/ui/trash-server`: the trash every app writes (`<trash>/<id>/<path>` with `trashed.json`), restore,
  delete forever, clearing old entries (`FolderTrash`), and the disk check that undo in Files relies on (`stampOf`,
  `moveChecked`, `FolderTrash.move`; a refusal is a `TrashError` with its reason and HTTP status). It never reaches
  outside its folder: symlinks are resolved, a path into the trash itself is refused, restore moves only what was
  trashed, and an entry whose `trashed.json` names a path outside it is refused. `purge()` empties the trash and
  `purge(id)` deletes one entry: an empty id is refused, never the whole trash. A hub's trash (a `dir` of
  `.paperboat/trash`) stays out of `.paperboat/history`, `log` and `out` in every app; `keepOut` names what else.
- `@paperboatlab/ui/write-server`: a file saved whole (`writeWhole`; `writeNew` for one that isn't there yet): into
  a temporary file beside it, then renamed, so a save that fails leaves the file as it was and nothing beside it. A
  read-only file is refused (`checkWritable` asks first), one replaced keeps its mode, and a `WriteError` says why in
  plain words, with its reason and HTTP status. `check` runs right before the file is replaced (changed on disk).
  A link in the file's place is replaced. With `followLink` it stays and the file it points to is saved (its
  permissions checked, its mode kept); a link to no file is refused, and with `within` one that leads out of that
  folder, also when the link is changed while saving. `writeShots` never follows a link. `readWithin(within, file)`
  gives a file's bytes and `openWithin` its descriptor: files are opened beneath their folder, a link that stays in it
  is followed, and what is no file (a pipe) is refused without waiting. `check` gets where the opened file is.
- `@paperboatlab/ui/app-server`: `serverHello()`, the `{type: "server", id}` a server writes first on each
  event-stream connection (the page's `ServerGone` uses it), and `reveal(dir)`, which opens a folder in the OS file
  manager outside the Paperboat session, so stopping the session leaves the file manager open; `writeShots(root,
  files)`, Screenshot and annotate's Save written into the open folder (below). `ownUserOnly(server, app)`, called before
  `listen`, makes a server on 127.0.0.1 answer only the programs of the user it runs as: it asks the system whose each
  connection is (`isOwnConnection(socket)`), on Linux and macOS.

  An event stream is read over a WebSocket at its own address: a browser keeps six requests open to one address, and a
  stream held by each would leave no connection for a save. The page takes one with `eventStream(url)` or
  `eventSocket(url)` (`@paperboatlab/ui/workspace`); the server hands the upgrade to its own request handler, which
  checks and writes what it always has:

  ```js
  server.on("upgrade", (req, socket, head) => {
    if (req.url.startsWith("/events") || req.url.startsWith("/__paperboat/pbr/events"))
      return eventUpgrade(req, socket, head, handle);
    // the server's other sockets
  });
  // in handle, once the request is checked
  if (socketOnly(res)) return; // a plain request: 426
  res.writeHead(200, { "content-type": "text/event-stream" });
  ```

  A status the handler refuses with is the socket's close code, 4000 plus the status, and ends the page's tries.
  `closeUpgraded(server)`, called once, has `server.closeAllConnections()` close those sockets too: without it a server
  that is told to stop waits for the pages that are open.
  `pbrRelay`'s `events` needs the upgrade too.
- `@paperboatlab/ui/sign-in-server`: the self-contained Paperboat Launcher developer-code sign-in page
  (`renderSignInPage`, `sendSignInPage`), its companion status card (`renderSignInStatusPage`, `sendSignInStatusPage`),
  a build-time template (`renderSignInTemplate`) for non-Node servers, and its CSP/no-store headers (`signInHeaders`,
  `SIGN_IN_CSP`). Shows the Paperboat horizontal wordmark and the hub's escaped display name only; fonts and SVG are
  inlined with no `<script>` tags or external requests, and auth/cookies/sessions stay in the server.
- `@paperboatlab/ui/messages-server`: the message catalogue's lookups, the same on the page and the server
  ([export.md](export.md)).
- `@paperboatlab/ui/docs-site`: `docsSite(docs, to, version)`, for an app's build: its docs folder exported beside its
  page, which F1's window reads with no connection. The Malachite that does it is pinned there for every app;
  `MALACHITE=<folder>` uses another.
- `@paperboatlab/ui/webparts/build`: see below.

## Web parts

Toolkits installed beside an app can bring UI of their own (a Board face, a panel). The page loads them at start:

1. `loadWebParts({ list, host })` (`@paperboatlab/ui/webparts`) asks the page's own server for the list
   (`[{ name, js, css? }]`), links each part's CSS, imports its bundle and calls its `register(host)` in the list's
   order. Await it before drawing what the parts register into.
2. It takes only files the same server serves under `<list>/<name>/` (`webPartUrl`), never a URL from elsewhere. A
   part that fails is named in the result while the rest load.
3. A part's bundle keeps `WEB_PART_SHARED` (React and the kit's faces) external. The page supplies its own copies
   through an import map: `sharedModules` from `@paperboatlab/ui/webparts/build` gives the page's esbuild build one
   entry per shared module (`shared/<specifier>.js`, built with `splitting: true` so the page and its parts share one
   copy) and the `<script type="importmap">` for its `index.html`.
4. Parts can come after the page opened (a station's module built and placed its toolkits' parts, a toolkit
   installed). `webPartsLoader({ list, host })` loads them again on each `load()`, taking only the parts it hasn't
   tried yet, so none is imported or registered twice; loads made meanwhile wait their turn. What draws with the
   parts reads `useWebPartsVersion(loader)` and draws again when one registers.

## Where to save a file

`usePickSave()` (`@paperboatlab/ui/workspace`) gives `pick({ name, types, title, home })` and an `element` to put in
the tree. In a Paperboat window `pick` is the system's save dialog (`shell().pickSave`); in a browser tab it is
`TypedPath` in save mode, a whole path typed, starting at `name` with the home folder as `~` and giving it back with
`~` expanded (`untilde`, the inverse of `tilde`). Cancelled, it is null.

## Another window opened another folder

A server has one folder or hub open for all of its windows. `OtherPlace` (`@paperboatlab/ui/workspace`) is the dialog
of a window that has something unsaved while another one than its own is open. The app gives its name, both places,
what has unsaved changes, `onBack` (opens the window's own again), `onDiscard` and `text()` for Copy. A window with
nothing unsaved is for the app to load again.

## A guest who is out of a shared hub

`AccessEnded` (`@paperboatlab/ui/workspace`) is the window a guest reads when their sign-in to the hub ended, or, with
`by`, when the host took them out. Its words are the kit's, and so is its key back in: the hub's own address in a new
tab, for somebody who wasn't taken out. The app gives `onClose`, its help id, and what it keeps of what wasn't sent:
`keys` (Download draft), or a list with its Copy keys as `children`, which makes the window a sheet. When the window
shows, and what happens once the sign-in works again, are the app's part.

## An example of a package that isn't installed

`ExampleOffer` is the dialog, and `useExampleOffer` what an app does around it: it offers the package when opening an
example names one to install (a refusal or an answer, `installOffer`), reads what the package adds from the install's
dry run, installs with one toast that says each line, opens the example afterwards, and offers the next package if it
needs one. The app gives its examples, its `open`, `plan` and `install` calls, its `show`, the toasts' words and what
to say when an example can't be opened. The hook gives the dialog ready to draw, or null (`offer`, inside the app's own
help id), and `offerExample` takes an example as `exampleCommands` gives it. `copyExampleTo` is the example banner's Copy: into the folder the example was
opened from, else one the system picks, else one the app asks for, and it says how the copy went. An app that copies
into a shared hub for a guest says it with `exampleCopied(name, path, "hub")` and `exampleNotCopied`.

`AppOffer` is the offer of an example's app: an example that opens with a newer version of an app fails to open with
`needs_app` (`appOffer` reads it), and this says so in one sentence with one key, "Install and open" or "Update and
open". Where that version wants a newer Paperboat, the key is `paperboatKey` and goes to Paperboat's update. A `guest`
of a shared hub reads that the host has to, with only Close. `leaves` is what the update would leave waiting.

## Screenshot and annotate

The kit holds the whole of Screenshot and annotate (View menu, Ctrl K): the capture dialog, the browser's capture, the annotate
window with marks anchored on the app's parts, Copy, Retake, and Save into the open folder's `screenshots/` with a
scene file Shots reads. An app only wires it in:

```tsx
import { useScreenshot } from "@paperboatlab/ui/annotate";

const shot = useScreenshot({
  app: "julix",
  folder: folderName,
  save: folder ? (files) => writeFiles(files) : null, // each { path, data: Blob }, relative to the open folder
  setup: () => ({ open: { file: openFile } }),         // what Shots needs to open the same view
  notify: toasts.show,
});
// shot.commands go into the app's command list; {shot.element} into its tree.
```

Marks find their parts by help id first (`data-help`), then by role and label, so Retake keeps them on their parts.
The scene format is Shots' version 1; `@paperboatlab/ui/annotate/core` is its parser and runner without React, and
`installSceneRunner()` puts the runner on `window.paperboatScenes` for Shots to call. In Electron, the window's
session needs a `setDisplayMediaRequestHandler` that grants the window's own frame.

In a browser tab the share prompt also offers other tabs, windows and the screen. The kit asks for this tab
(`preferCurrentTab`, `selfBrowserSurface: "include"`, `monitorTypeSurfaces: "exclude"`), names the tab with a
capture handle where the browser has one, and checks the track it gets: a window or the screen
(`getSettings().displaySurface`), or a tab whose capture handle isn't this one's, is stopped at once, nothing is
captured, and the window says so with `kit.msg.capture-not-this-tab` and Try again. A Paperboat window
(`window.paperboatShell`) is not checked: its shell grants only the window's own frame.
The capture dialog says the browser asks first only in a browser tab; in a Paperboat window it says that only the
window is captured (`asks` in the options says either way).

What a server accepts from Save is one rule, exported as data beside `shotFiles`: a path `isShotPath` takes
(`screenshots/<name>.webp`, `.png` or `.scene.toml`, the name of letters, digits, `_ . -`, not starting with a dot),
bytes `shotKind` finds of that kind (PNG's or WebP's signature; a scene is text with no NUL), at most `SHOT_MAX`
(32 MiB). A Node server writes them with `writeShots(root, files)` (`@paperboatlab/ui/app-server`): every file checked
before any is written, never through a link (a `screenshots/` leading out of the folder, a link in a file's place),
each written whole (`write-server`); a refusal is a `ShotError` whose message the server sends back, and a read-only
file or a disk that takes no write is a `WriteError`. A C++
server keeps its own copy of the same rule, by the same names.

## Another app's file

A click on a file goes by one rule, the same in every app: **Settings › General › Other apps** (`settings.json`
`otherFiles`) is **Preview first** (the default) or **Straight to the app**. An app makes one call and has no rule of
its own:

```ts
import { openAnywhere } from "@paperboatlab/ui/workspace";

openAnywhere(path, {
  apps, self: "julix", openIn, before,              // apps: the whole `paperboat app list`, `installed` and all
  click: settings.otherFiles, mode: settings.open,  // the two settings
  here: (p, other) => (other ? showReadOnly(p, other) : openFile(p)),
});
```

- `here(path)` is a file no other app owns. `here(path, other)` is another app's, to show read only here:
  `other.app` for **Open in …** above it, or `other.words` to say while that app isn't installed.
- What names the app (Open in …, Switch app…, a run card's Open) passes `explicit: true` and goes there whatever the
  setting says; `AppSwitcher` hands that to `onFile`.
- Without `click`, another app's file goes to its app.

### In a floating window

An app that isn't made to show text makes a different one call, and gets the window that shows the file too:

```tsx
import { useFilePreview } from "@paperboatlab/ui/preview";

const preview = useFilePreview({
  apps, self: "simplicial", settings, openIn, before, failed, // settings: the app's shared settings, as it holds them
  here: openFile,                                            // a file this app's own manifest names
  read: (path, signal) => fetch(fileUrl(path), { signal }),  // a file of the workspace, from the app's server
});

<HubFiles onOpen={preview.open} … />              // the card stays open beside the window
<AppSwitcher onFile={preview.open} … />           // names the app, so goes there
{preview.window}                                  // once, anywhere in the page
```

- `open(path)` does what `openAnywhere` would with `settings.otherFiles`, and also shows a file no app owns. It returns
  true when the file is in the window. Pass `originOf` for `.pbr` files, as to `openAnywhere`.
- A side panel's `FileTree` calls `preview.open(entry.path)` from `actions.onOpen`. The arrows through the list that
  asked swap what the window shows.
- The window sits in the middle of `.bay` (or `[data-main]`, `[data-focus]`), beside `HubFiles`' card. A press there
  closes it; the bar, side panels, rails and the run notch don't. An app passes nothing for this.
- `OpenInKey` is the window's Open in key, for a bar above another app's file elsewhere.
- A results file (`.pbr`): pass `originOf` and, for an app with no view of its own for one, `results`, its
  `pbrClient`. A file that no other app takes then shows in the window: what made it and when, how the run ended and
  whether its source changed, over `ResultsPlot`. An app that shows one in its own place puts `ResultsFile` there, or
  its parts `useResultsFile`, `ResultsAbout` and `ResultsDrawn`; `resultsFacts` (`/results`) reads the same from a
  manifest with no React.

## Playing a finished run back

An app's own picture of a finished run (a 3D view, a replay) plays it back with the kit's clock. The app keeps the
playhead, the speed and the loop where it keeps the rest of its state.

```tsx
import { type Playhead, playOn, startOrStop, usePlayClock } from "@paperboatlab/ui/plot";

const run = { from: t[0], to: t.at(-1) }; // the run's own time
const [head, setHead] = useState<Playhead>({ time: run.from, playing: true });
usePlayClock(head.playing, (seconds) => setHead((h) => playOn(h, { ...run, loop }, seconds * speed)));
// Play and Pause: at the end, Play begins the run again
const toggle = () => setHead((h) => startOrStop(h, run, !h.playing));
```

## Results files (`.pbr`)

A run's results, and any later kind of Paperboat file, are a Paperboat container: a zip of plain text with a
`manifest.toml`, or the same files in a folder. Its spec is paperboat's
[docs/pbr/container.md](https://github.com/paperboatlab/paperboat/blob/main/docs/pbr/container.md), the results kind's
[docs/pbr/results.md](https://github.com/paperboatlab/paperboat/blob/main/docs/pbr/results.md). Two subpaths hold it,
with no React and no new dependency, the same in a page and in Node:

- `@paperboatlab/ui/pbr`, the container: `readPbr` (the zip from a `File` or `Blob`, from a URL by HTTP Range, or the
  folder form from your server's listing as a `PbrFolder`), each part read on its own with `open`, `text` or `rows` (CSV
  row by row) and its hash checked as it streams; `PbrWriter`; `rewritePbr`; `formatDouble` and `parseDouble`, the one
  spelling of a number every writer shares.
- `@paperboatlab/ui/results`, the results kind on it: `readResults` and `ResultsWriter`.

```ts
import { readResults } from "@paperboatlab/ui/results";

const r = await readResults(file); // a File, a Blob, a URL (read by Range) or a PbrFolder
if (r.opens === "container") showAsFile(r.pbr.manifest); // a newer results major, or another kind
for (const s of r.signals) console.log(s.id, s.unit, s.table);
const main = await r.readTable("main"); // { t: { type: "f64", values: Float64Array }, "motor.w": … }
for await (const row of r.rows("main")) draw(row); // or one row at a time: t first, then each signal's columns
if (r.unknown.length) note(`made by a newer app: ${r.unknown.length} fields not shown`);
```

```ts
import { ResultsWriter } from "@paperboatlab/ui/results";

const w = new ResultsWriter({ manifest: { created: new Date(), origin: { app: "julix" }, results: {
  run: { status: "finished", start: 0, stop: 5 },
  table: [{ id: "main", kind: "variable" }],
  signal: [{ id: "motor.w", table: "main", unit: "rad/s" }],
} } });
await w.source("flows/motor.psf", flowText); // copied under sources/, its hash in [[source]]
const main = await w.table("main", ["t", "motor.w"]);
for (const [t, x] of samples) await main.row([t, x]);
const done = await w.finish();
const blob = await new Response(done.zip()).blob(); // or pipe done.zip() to a file
```

A run that is still going has the same shape: `LiveResults` takes the manifest a writer would, and the run feeds
it. A plot reads it as it reads a file and follows it as it grows.

```ts
import { LiveResults } from "@paperboatlab/ui/results";

const live = new LiveResults({ title: "Motor", results: { table: [{ id: "main", kind: "variable" }],
  signal: [{ id: "motor.w", table: "main", unit: "rad/s" }] } });
live.append("main", [[t, w]]); // rows as a writer's: t, then each column; or appendColumns("main", { t, "motor.w": w })
live.event({ t: 1, kind: "mode", name: "load on" });
live.cut(playhead); // a replay: only what is at or before the playhead shows (null: all)
live.replace("main", { t, "motor.w": w }); // the table written anew (a host that thins what it keeps)
live.finish(); // the run ended; live.resume() runs it again
```

A run that is over and held only as columns (a pinned card's copy of its curves) is the same source, made at once. A
plot draws it as it draws a file, with no live controls; it has no `.pbr` to export a part of.

```ts
const copy = LiveResults.over({ t, columns: [{ id: "motor.w", name: "Speed", unit: "rad/s", values: w }] });
```

- **Where it is written while it runs.** `PbrWriter` and `ResultsWriter` write the folder form into a `PbrStore`
  (`write`, `append`, `open`); `memoryStore()` keeps it in memory. A server that writes a long run gives a store on disk
  rooted at `.<name>.writing/` beside the target, calls `flush` now and then, and after `finish` pipes `zip()` into
  `.<name>.zipping` and renames it to `<name>` (container.md 1.6). A crash leaves the folder, which `readResults` reads as
  a run stopped at its last whole row.
- **Numbers.** Integers in a manifest are `bigint`s and doubles `number`s, so `1` and `1.0` stay apart; a key the spec
  gives as an integer (`bytes`, `rows`, `cores`, a seed, a `shape`) may be given as a whole `number`. Table cells: `f64`
  a `number`, `i64` a `bigint` (or a safe whole `number`), `bool` a boolean, `text` a string; `null` is missing.
- **Kept on rewrite.** `rewritePbr(pbr, { manifest: (m) => { m.title = "…" } })` copies every part it isn't told to
  change byte for byte (listed or not) and writes every key as it was read.
- **Choices the spec left open**, now in container.md (paperboat#519): a date and time is written in UTC with `Z`, with its milliseconds only
  when they aren't zero (a `Date` holds nothing finer); an empty table keeps its header; a source is plain text when
  it is valid UTF-8 with no NUL byte; the log's line between its first 10 000 and last 1 000 has the wall time of the first line it leaves out. A copy's media type is by its extension, as container.md 4.1 says.
- **Secrets.** `ResultsWriter` writes what looks like a key, a token or a password as `[removed]` in every text it is
  given (the manifest, text cells, events, parameters, the log), doesn't copy a source that holds one, and says both in
  the log's last lines: container.md 5.6, the rule of paperboat's own library. A value removed for its name is also left
  out of what is written after it, when it has 8 characters or more with a letter and a digit. `PbrWriter` alone writes
  what it is given.
- **Conformance.** `test/fixtures/pbr/` is paperboat's fixture set at the commit in its `PIN`; `npm test` reads and
  writes every case, and CI checks the copy. To take newer fixtures, see ARCHITECTURE.md's "Where to change".

### Its icon and the app it opens in

No app owns `.pbr`: every app views it (paperboat's apps.toml `views`), and it opens in the app that wrote it. Its
manifest, the zip's first entry, says what it is and who made it; `pbrHead` reads only that (the zip's directory and
the manifest, by Range for a URL):

```ts
import { pbrHead } from "@paperboatlab/ui/pbr";
import { openAnywhere, openInItem } from "@paperboatlab/ui/workspace";

const head = await pbrHead(urlOf(path)); // { kind: "results", app: "simplicial" }, or null: not a container
entry.container = head?.kind; // the file tree's icon: file-results for results, a Paperboat file for a kind not known
openAnywhere(path, { apps, self, here, openIn, originOf: async (p) => (await pbrHead(urlOf(p)))?.app });
openInItem(path, apps, self, run, head?.app); // Open in <the app that wrote it>, when it isn't this one
```

- **The icon.** `fileIconFor(name, "file", false, kind)`: `file-results` for results and for a `.pbr` not read yet
  (results is the container's one kind in 1.0), the Paperboat mark for any other kind. `table` stays the plain CSV's.
- **The app.** `resultsOwner(origin, apps, self)`: the app the manifest's `origin.app` names, when it is installed and
  isn't this one; else it opens here, in the app the user is in. A file whose manifest can't be read opens here too.

### Plotting a results file

`ResultsPlot` (`@paperboatlab/ui/plot`) draws a finished results file: each signal on its own time base, `hold`
signals as stairs, events as markers, an axis per unit (or a lane per unit, and always past three units), the min and
max of each pixel so a run of tens of millions of points stays smooth. Zoom with the wheel or Z, pan by dragging,
A or Home for the whole run, C for two cursors and their deltas, G for the grid; time, x–y and fft.

```tsx
import { PlotLink, ResultsPlot } from "@paperboatlab/ui/plot";

const r = await readResults(file);
<ResultsPlot
  results={[r, { results: older, label: "julix 0.3" }]} // the first is the run; the others are compared, dashed
  onCompare={pickAnotherFile} // + compare: the app adds a file to `results`
  onRemove={(i) => drop(i)} // a compared file's ×
  onSaveView={(view) => saveView(view)} // ⋯ › Save view: a [[results.view]] table to write into the file
  link={link} // plots sharing a PlotLink show the same time span
  wheel="ctrl" // in a page that scrolls: the wheel zooms only with Ctrl
/>;
```

- **The view** it shows first is `view` (a `[[results.view]]` table), else the file's first view, else its first three
  signals over the whole run. `viewFrom` and `viewTable` read and write one.
- **Compare.** The same signal in each file is overlaid, the compared ones dashed, each file a chip to hide or remove;
  Δ draws each compared file minus the first. Files whose tables' hashes all match are marked *bit-identical*
  (`bitIdentical`).
- **Display units.** A signal's `display_unit`, a view's `display_units`, or the user's choice in the legend (rad/s as
  rpm); `displayChoices(unit)` lists them.
- `small` makes a thumbnail: no bar, no legend, no pointer.
- **A live run.** Given a `LiveResults`, the plot follows it as it grows: the last `window` seconds (10 by
  default; `span="squishing"` for the whole run, also in ⋯), or a trigger's window (`trigger`, the trigger key or T,
  its level dragged at the plot's right edge). Its status shows after Home; F freezes it, Home follows again. Once
  the run finished it shows whole; at a replay's playhead (`live.cut(t)`) the window ends there. `onSpan` and
  `onTrigger` hear the user's changes, for an app that keeps them.
- **The Scope is this plot in live mode.** `Scope` (`@paperboatlab/ui/scope`) keeps its own props, `ScopeChannel`s
  and `ScopeSettings`, and its chrome (the legend, the caption's keys and menus, the exports); its channels become a
  live source (a table each, appended as their version ticks, written anew when a host thins them) and its screen is
  `ResultsPlot` in the screen's inks (`screen`: the instrument's mode, hidden channels, draw style, log y, grid, tool
  and cursors). An app that has a Scope changes nothing.

### Export and import

The plot's ⋯ menu exports what it shows, the same in every app (Results format, stage 8). A page carries no `.pbr`
writer: of a file the pbr service holds, Results, CSV and MAT are the service's own (every sample, CSV and MAT in the
file's units); of any other run, CSV and MAT are made in the page from what is drawn.

- **Results (.pbr), visible range… / all…** (only of a file the service holds): a results file of the shown signals
  (`resultsSubset`). Only the tables and signals not shown are left out, and for a range the rows and events outside it;
  every other part and key, the origin and the sources included, is kept as it was.
- **CSV, visible range / all**: the shown signals on one time base, `name (unit)` headers (made in the page: in their
  units as shown), an event's two rows kept two, `-0`, `NaN` and `Inf` spelt as the format spells them (`signalsCsv`).
  Where the app chooses what is shown, every file's time and signals side by side instead, headed `name (label) (unit)`
  in the file's units (`shownCsv`).
- **MAT…**: a MATLAB v7 file, each signal a struct `{time, values, unit}` named by its id as MATLAB's
  `makeValidName` would (`motor.w` is `motor_w`), the parameters one struct `parameters` (`resultsMat`).
- **Picture, PNG / SVG** and **Copy picture** (Ctrl Shift C while the plot has the focus): the plot drawn by the kit,
  in the page's theme, with its title, axes, events and legend (names that don't fit a row stand in more, and the
  picture is that much higher). The SVG is `resultsSvg`'s drawing; the PNG is that SVG on a canvas; Copy picture puts
  the PNG on the clipboard, for Screenshot and annotate or any app.
- **Import › CSV… / MAT (dsres)…** (only with `onImport`): a CSV (the first column the time, units from `name (unit)`
  headers) or an OpenModelica `_res.mat` or Dymola `dsres.mat` goes to the service, which writes it as a `.pbr` beside
  the run shown when the service holds that one, else in its folder for runs; `onImport` gets it to open.

Each export is saved where `usePickSave` says (the system's save dialog in a Paperboat window, else the path typed) and
written by the app; without `save`, it is a browser download.

```tsx
<ResultsPlot
  results={[r]}
  save={(path, data) => writeFile(path, data)} // the app writes each export at the path picked
  home={homeFolder} // the typed path's ~
  onImport={(results, path) => openResults(path)} // ⋯ › Import made this .pbr
  client={client} // where an import goes; needed when the page isn't at its server's root (a shared hub's)
  onNotice={(text, failed) => toasts.show(text, failed)} // "Saved …", "Picture copied", or why it failed
/>
```

The same without a page: `@paperboatlab/ui/results` has `signalsCsv`, `csvResults`, `resultsMat`, `dsresResults`,
`resultsSubset` and `resultsSvg`, none of which need a DOM. `resultsSvg(r, { view, theme, width, height })` draws a
file's view as a standalone SVG: Malachite's reader embeds it as the static form of a plot.

```ts
import { readResults, resultsSvg } from "@paperboatlab/ui/results";

const svg = await resultsSvg(await readResults(bytes), { theme: "dark", width: 720, height: 360 });
```

A page that shows the names as its own text takes them from the figure and draws without them; `px` thins a long run
for a narrower drawing:

```ts
import { figureSvg, resultsFigure } from "@paperboatlab/ui/results";

const fig = await resultsFigure(results, { title: false, px: 360 }); // fig.legend: each name, unit, colour slot, dash
const narrow = figureSvg({ ...fig, legend: [] }, { width: 360, height: 280 });
```

A figure is drawn in a frame with a grid. For the look of a live plot set `frame: false` on it (open axes, their numbers
muted), `grid: "y"` (the lines across alone, as ResultsPlot) or `false`, and for Plot2D's `ticks: 5` (the marks'
length), `text: 11` (the numbers' size), `stroke: 2` (the lines' width) and `count: 8` (about how many numbers a y axis
has).

## The file tree

`FileTree` (`@paperboatlab/ui/files`) is every app's Files tree: the host gives it the entries and does the changes,
the tree keeps only how it is shown. What it does for every app, with nothing to set (paperboat-ui#358, #359):

- **Folders start closed**, but those holding the open file (`active`), whose row is scrolled into view. Give `keep`
  a key for the hub or plain folder (its id, its path) and the tree keeps its open folders on this machine
  (`localStorage`, never in the hub). `closed={false}` starts every folder open, as before.
- **The open file is revealed** whenever `active` changes, however it was opened (a link, search, back and forward,
  a file loaded after the tree): its folders open and its row comes into view, without the focus (VS Code's
  autoReveal). Once a file: a folder shut afterwards stays shut. `reveal` still also gives the row the focus.
- **Renames keep folders open:** tell the tree with `FileTreeHandle.moved(from, to)` (a rename, a move, their undo)
  and the open folders at or under `from` stay open at `to`. Folders gone from the entries leave the kept state.
- **Compact folders:** a folder whose one entry is a folder is drawn with it as one row (`a/b/c`), as VS Code does;
  `compact={false}` draws each.
- **Deep folders:** the first three levels keep 14 px a level, deeper levels take 6 px with a guide line a level.
  Once the rows in view are in a folder on the third level or deeper, a band over the tree names the folders above:
  `rootName` (the hub's or folder's name, going back to the top), `…` for those with no room, then a crumb each,
  and the folder you are in. A crumb goes up to its folder and chooses it; the rows never move sideways.
  Bound the tree's height (a flex column with the tree `flex: 1; min-height: 0`) so it scrolls itself; in a host that
  doesn't (a panel body that scrolls), the band, its scroll padding and the crumbs follow that ancestor instead.
- **Names** that don't fit are cut in the middle, measured in the row's own font (CJK and emoji too), never inside a
  character (a joined emoji, a flag), keeping the extension; two rows of one folder never read the same (each keeps
  more of its end). A row's tooltip (the kit's, after a rest)
  has its name and path, and its whole name stays its accessible name.
- **Keys:** ↑ ↓ move, → and Enter open, ← closes an open folder and otherwise goes up a level, Backspace goes up a
  level, and only Del moves to the trash (`onDelete`).
- **The head** (`FilesPanel`, or `FileRail`): the app declares its `actions`, and the kit decides which show. New file and
  New folder (`id` "new-file", "new-folder") get a key; everything else goes in ⋯, the kit's Filter (`filter`) and Collapse
  all (`collapseAll`, the tree's `FileTreeHandle.collapseAll()`) first, then the app's own in the order given, each keeping
  its `shortcut`. A filter that is on marks ⋯ and shows a chip under the head that clears it. `HubFiles` (the flyout of an
  app with no Files panel) has Collapse all in its ⋯; give it `keep` too.
- **A folder's own icon** (hubs only): an emoji in `FileEntry.icon`, drawn where the folder icon goes. With
  `actions.onSetIcon` the tree's menu has Set icon… (an emoji picker from the kit's own set, with search and the
  recent ones) and Reset icon; an app's own `menu` adds them with `folderIconItems(entry, tree, onSetIcon)`. The app
  keeps the choice (Malachite: `.paperboat/icons.toml`, one folder path from the hub's root to its emoji).

```tsx
import { FileRail, FileTree, folderIconItems, type FileTreeHandle } from "@paperboatlab/ui/files";

const tree = useRef<FileTreeHandle>(null);
<FileRail name={hub.name} collapseAll={() => tree.current?.collapseAll()} tree={
  <FileTree ref={tree} entries={entries} active={open} keep={hub.id} rootName={hub.name}
    actions={{ ...actions, onSetIcon: (folder, emoji) => saveIcon(folder.path, emoji) }} />
} />;
```

A row carries its path in `data-path` (no native `title`): tests and hosts find a row with
`[role=treeitem][data-path="…"]`. Rows also carry `aria-level`, `aria-setsize` and `aria-posinset`.

## The diff viewer

`@paperboatlab/ui/diff` shows what changed between two texts (a saved copy beside the current one). `DiffView` takes
`before` and `after`, or `rows` an app made itself, and draws them in `Unified` or `Split` view, with line numbers and
long runs of unchanged lines folded into a band that opens where it stands. It carries no app's words: `labels` names
the two sides, `emptyText` says what an unchanged pair reads.

```tsx
import { DiffView } from "@paperboatlab/ui/diff";

<DiffView before={saved} after={current} labels={{ before: "Saved", after: "Now" }} defaultMode="split" />;
```

`diffLines`, `diffStats`, `splitRows` and `collapseSame` (the same subpath, no React) are its pure half: the rows for
two texts, their counts, Split's pairs, and the rows with the folded runs, for an app that wants the data without the
picture. An added line is teal and a removed one amber (`--diff-add-*`, `--diff-del-*` in `tokens.css`); red stays for
what failed.

## Caret indicator and selection format bar

`@paperboatlab/ui` ships two lightweight floating surfaces for editors:

- `CursorIndicator` (`src/dialogs/CursorIndicator.tsx`, pure placement in `cursorIndicatorModel.ts`): a compact 20 px
  non-interactive chip (`pointer-events: none`, `z-index: var(--z-overlay)`) anchored ~5 px below a caret rect or
  point, flipping above when clipped and scaling with `pageZoom()`. Pass either shorthand `label` + `glyphStyle` or
  `badges`, optional `tone` (`"accent"` default, `"neutral"`, `"muted"`, `"danger"`), optional `hint`, and optional
  `announce` for a visually-hidden `aria-live="polite"` announcement on mode changes.
- `FormatBar` (`src/dialogs/FormatBar.tsx`): a compact floating formatting toolbar (`z-index: var(--z-float)`,
  `role="toolbar"`) anchored above a selection rect with flip-below fallback via `useFloat`/`placeFloat`. Pass
  declarative `items` (`{ id, label, title?, style?, active?, disabled?, onSelect }` and `"-"` or
  `{ type: "separator" }` entries); mousedown prevents default so clicking toggles keeps the text selection intact.
- `@paperboatlab/ui/editor` adds `cursorModeBridge`, `useCursorMode` and `cursorIndicatorPropsOf` (`src/editor/cursorMode.ts`)
  so Vim and Helix modes (`N`, `I`, `V`, `R`, `SEL`) can drive `CursorIndicator` from CodeMirror caret coords without
  extra plumbing:

```tsx
import { CursorIndicator, FormatBar } from "@paperboatlab/ui";
import { Editor, cursorIndicatorPropsOf, useCursorMode } from "@paperboatlab/ui/editor";

const { snapshot, extension } = useCursorMode(settings.keymap);
// Pass `extra={extension}` to <Editor />, then render:
<CursorIndicator {...cursorIndicatorPropsOf(snapshot)} />;
```

## Docs

An app's reference pages (keys, Ctrl K commands, settings, messages, help ids) are generated from its code by the
kit's docs export: [export.md](export.md).
