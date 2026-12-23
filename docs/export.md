# What the apps export for the docs

Each app writes five JSON files that the docs build reads, so the reference pages (Shortcuts, Ctrl K
commands, Settings, Messages, and every help id of the Interface reference) are generated from the code and
can't drift. The kit builds them (`src/export/docs.ts`); an app's `npm run docs:export` calls it with the app's own
command list, menus and message catalogue and writes them to `docs/export/` in the app's repository.

Every file starts with the same head:

```json
{ "schema": "paperboat-keys/1", "app": "julix", "version": "0.3.0" }
```

- `schema`: the shape's name and its number. A change that drops or renames a field raises the number.
- `app`: the app's manifest name (`julix`, `malachite`, `articula`, `simplicial`, `launcher`).
- `version`: the app's version as in its `package.json`.

What the kit makes the same in every app (the File menu, Ctrl K, Focus mode, preview tabs, its own messages) carries
`"from": "kit"` in keys, commands and messages, the way a setting every app shares carries `"app": "all"`; an entry
without `from` is the app's own. The kit exports its own files too, with `"app": "kit"`, in paperboat-ui's
`docs/export/` (`npm run docs:export` there), for the platform's docs.

The files are committed. The docs build reads them at the release's tag for `/docs/<app>/<version>/`
and from `main` for `/docs/<app>/next/`. CI runs `npm run docs:export -- --check`, which fails when a file
differs from what the code makes now, is missing, or is left over (a `.json` the code no longer makes).

What an app writes is data: its help ids, its command list and menus, its message catalogue. The behaviour is the
kit's:

- The app's own module is its data and one call: `appDocs({ app, version, ids, messages, keep })` (`help/appDocs.ts`)
  gives `HELP` (the ids by their last part: `HELP.files`), `docsAt()`, `docsUrl(id)`, `home()` and `openDocs()` (its
  docs at this version), `setVersion(v)` (a version learned at run time), `toast(id, values)`, `news(said)` (words a
  server filled in), `heard(id, words)` (a server's message by its id), `failed(id, error, values)` (Learn more is the
  error's own message when it names one), and `f1(fallback)` and `f1Key(fallback)` (F1, below).
- The catalogue's lookups, `catalogue(messages)` → `{ spec, say }` (`@paperboatlab/ui/messages-server`, plain
  JavaScript with no imports), are the page's and a Node server's alike: a server refuses with `say(id, values)`, sent
  as `{error, id}`. A C++ server's are generated: `runDocsExport({ …, cpp: { file, namespace, source } })` writes the
  header `cppMessages` makes from the catalogue's `server` messages, with `throw say(id, {{"name", value}})`, and
  `--check` fails when it is stale.
- The docs' version a build opens is `docsVersion(root)` (`@paperboatlab/ui/export/files`): the package's version
  when the commit is that release's tag, else `next`.
- `npm run docs:export` is `runDocsExport({ root, entry })` (`@paperboatlab/ui/export/files`): `entry` is a few lines
  of TypeScript that export `files = docsExport({ … })` from the page's own modules; the kit bundles it, runs it and
  writes or checks `docs/export/`.
- The kit's own commands are added by `docsExport` itself, after the app's, as every window gets them: Screenshot and
  annotate's three (`kitCommands`). `kitCommands: { menu, group }` puts them where the app's page does (the
  Launcher's `launcher` menu); `kitCommands: false` leaves them out of an export with no window (the platform's CLI
  messages). One the app still lists by hand is not added twice (paperboat-ui#281).
- F1 is `helpAtFocus({ app, version }, openHelp, keep)`: the page of the panel or dialog with the focus (its
  `data-help`, from the `help` of `Panel`, `Dialog`, `Notch`, `Rail` and `PageRail`, or a `HelpScope` around a kit
  dialog or the `ConsoleWindow`), opened in
  the browser; else, or where `keep` says F1 is the app's own (a script's text), the app's Help. Only the key does
  this: Help… from a menu or Ctrl K opens Help.
- With a docs export (`appDocs({ …, reader: "/docs/" })`, below), F1 opens the docs panel instead: the page and heading
  of the id with the focus, looked up in the export's `reader/help.json`; an id it has no page for (or an export
  without `help.json`) keeps the browser's page above; with no id at the focus F1 shows or hides the panel, as the
  Docs key does. `appDocs` then returns `panel`, the panel's state, for `DocsPanel` and `DocsKey`
  ([reader.md](reader.md#f1s-docs-panel)).
- Learn more is a catalogue message's toast: `messageToast(spec, params, { app, version })` gives it its `help`
  link, and `failedToast` keeps the `help` of an error that carries one (a server's refusal that names its message).
- The kit's own toasts (`kitToast`, `failedToast`, `copiedToast`) carry their message's id as `msg`; the app wraps its
  window in `<DocsScope docs={{ app, version }}>`, and the toasts and the bell under it link a toast with `msg` and no
  `help` to that id's page in the app's docs. The app's `messages.json` carries the kit's messages, so the page is
  there.

## Help ids: `help-ids.json` (`paperboat-help-ids/1`)

```json
{ "schema": "paperboat-help-ids/1", "app": "julix", "version": "0.3.0",
  "ids": [
    { "id": "julix.panel.figure", "kind": "panel", "title": "Figure" },
    { "id": "julix.dialog.settings", "kind": "dialog", "title": "Settings" },
    { "id": "julix.dialog.settings-shortcuts", "kind": "dialog", "title": "Shortcuts", "parent": "julix.dialog.settings" },
    { "id": "julix.msg.read-only-folder", "kind": "message", "title": "This folder is an example" }
  ] }
```

- `id`: `<app>.<kind>.<name>`, kebab-case `<name>`; stable: once shipped, an id is never renamed or reused.
- `kind`: `panel`, `dialog`, `page` (a whole view, as Start), `block` (a block of a canvas, as Simplicial's lag:
  `simplicial.block.lag`, documented by a note of the app's docs hub) or `message`.
- `title`: what the app calls it, as shown.
- `parent` (optional): the id it sits in: a panel inside a page, a tab in a dialog. Listed after its parent.
- Order: the panels and pages in window order (left to right, top to bottom), then the dialogs, then the
  messages in catalogue order.

Every id the app uses is here and every id here is used (a test in the app). The docs build fails when an id
has no page: a `panel`, `dialog` or `page` in the Interface reference, a `message` in Messages.

**Where F1 and Learn more go:** `https://paperboatlab.org/docs/<app>/<version>/help/<id>.html`, `<version>`
being `next` for a build that isn't a release. The docs build writes one small page per id there, which
redirects to the section that documents it, so the docs can move a section without the apps changing.

## The docs export F1 reads: `reader/help.json` and `reader/contents.json`

An app whose docs are a Malachite hub ships that hub's site export (Malachite reader, malachite#276: `paperboat hub
site`) in its release and serves it at `/docs/`, so F1 works offline and shows the docs of the version running. The
kit's docs panel reads two of the export's files; Malachite's export writes them.

```json
{ "schema": "malachite-reader-help/1",
  "help": { "simplicial.block.lag": "stations/wiring#lag", "simplicial.panel.canvas": "stations/placing" } }
```

- `help`: each help id to the page that documents it, the page's path in the hub without `.md` (`index` for the start
  note), and `#` and the heading's anchor on the exported page for a section. Gathered from the notes' front matter:
  `help: [simplicial.block.lag#lag]`. An id no note lists isn't here.

```json
{ "schema": "malachite-reader-contents/1", "title": "Simplicial user guide", "icon": "reader/icon.png",
  "contents": { "root": { "id": "index", "title": "Simplicial user guide", "path": "index.md", "kids": [ … ] },
                "other": [ { "id": "glossary", "title": "Glossary", "path": "glossary.md" } ] } }
```

- `contents`: the contents as `@paperboatlab/ui/reader` takes them (`ReaderContents`, [reader.md](reader.md)): the
  start note and its chapters in reading order, and the Other pages (left out when the hub hides them).
- `title`, `icon`: reader.toml's, when the hub sets them. The panel's head names the guide by `title`, else the start
  note's title.

A page is `<page>.html` in the export; the panel shows it with `?embed&bare` and `#heading`.

## Key bindings: `keys.json` (`paperboat-keys/1`)

The standard keymap only: Settings › Editor › Keys' Vim and Helix keymaps are documented by a link, not exported.

```json
{ "schema": "paperboat-keys/1", "app": "julix", "version": "0.3.0",
  "keys": [
    { "keys": "Ctrl Shift Z", "mac": "⌘ Shift Z", "command": "edit.redo", "label": "Redo", "menu": "Edit", "where": "window" },
    { "keys": "F9", "mac": "F9", "command": "kernel.bp", "label": "Toggle breakpoint", "menu": "Kernel", "where": "editor" }
  ] }
```

- `keys`: as written everywhere (`Ctrl Shift O`, never `Ctrl+O`); a sequence is two strokes, `Ctrl K Ctrl O`.
  A command with two keys (`F5, Ctrl Shift Enter`) has one entry per key.
- `mac`: the same key on a Mac: `Ctrl` is `⌘`, `Alt` is `Option`, the rest as written.
- `command`: the command's id (as in `commands.json`).
- `label`: the command's words, as the menu shows them.
- `does` (optional): what the key does, where it does more than the command (F1: the page of the panel or dialog
  with the focus, else Help); Settings › Shortcuts shows the same words under the label.
- `menu`: the menu it sits in, by its label; `null` for one in no menu.
- `where` it applies: `window` (anywhere in the window), or only while the focus is in `editor`, `files`,
  `console`, `canvas`, `debug` (a debug run waits) or `dialog`.

## Ctrl K commands: `commands.json` (`paperboat-commands/1`)

```json
{ "schema": "paperboat-commands/1", "app": "julix", "version": "0.3.0",
  "commands": [
    { "id": "kernel.run", "label": "Run the script", "menu": ["Kernel"], "keys": ["F5", "Ctrl Shift Enter"] },
    { "id": "files.makePackage", "label": "Make a package from these…", "menu": [], "keys": [], "when": "files are chosen in Files" },
    { "id": "file.save", "label": "Save", "menu": ["File"], "keys": ["Ctrl S"], "when": "a file is open",
      "description": "Writes the open file.", "alias": ["write", "keep changes", "store", "save changes"], "from": "kit" }
  ] }
```

- `id`, `label`: as the registry has them; a label that names the open file is exported as it reads with none
  open ("Run the script").
- `menu`: the menu path, outermost first (`["View", "Theme"]`); `[]` for one only Ctrl K lists.
- `keys`: its shortcuts, as in `keys.json`.
- `when` (optional): when it can run, in plain words ("a .jl script is open", "a debug run waits"). Without it: always.
- `description` (optional): what it does, in one sentence of at most 80 letters.
- `alias` (optional): the other words the search finds it by, 4 to 8. The kit's commands have theirs; an app adds to
  them, or says the sentence its own way, with an entry `{ id, alias, description }` through `oneRowPerId`.
- `on` (optional): what has to be picked for it (`block`, `face`, `file.mo`).
- `first` (optional): the id of the command that must run before it can.
- Commands Ctrl K leaves out (`quiet`) and those made from data (one per example) are not listed.

## Settings: `settings.json` (`paperboat-settings/1`)

```json
{ "schema": "paperboat-settings/1", "app": "julix", "version": "0.3.0",
  "settings": [
    { "key": "editor.fontSize", "type": "number", "default": 12.5, "values": [11, 12, 12.5, 13, 14, 15, 16],
      "labels": ["11 px", "12 px", "12.5 px", "13 px", "14 px", "15 px", "16 px"],
      "app": "all", "page": "Editor", "section": "Look", "label": "Size", "applies": "now" },
    { "key": "editor.keymap", "type": "string", "default": "standard", "values": ["standard", "vim", "helix"],
      "labels": ["Standard", "Vim", "Helix"], "app": "all", "page": "Editor", "section": "Keys", "label": "Keys" }
  ] }
```

- `key`: the key in `$PAPERBOAT_HOME/settings.json`.
- `type`: `string`, `number`, `boolean` or `object`.
- `default`; and what it takes: `values` (one of them, with their `labels` as Settings shows them when it
  has them) or `range` (a number from, to); neither: any value of its type. What Settings offers and what the file
  takes are one list (the editor's sizes: `src/settings/editorChoices.ts`), so the two never disagree.
- `app`: the app that owns it, `all` for every app's (General, Editor).
- `page`, `section`, `label`, `hint`: where Settings shows it and its words.
- `applies` (optional): when a change takes effect: `now`, `next run` or `restart`.
- An app's file holds the settings it shows: every app's (General, and Editor in an app with a code editor), and its
  own. `docsExport`'s `pages` names the app's own pages; `editor: false` leaves Editor out (Simplicial, the Launcher).

## Messages: `messages.json` (`paperboat-messages/1`)

```json
{ "schema": "paperboat-messages/1", "app": "julix", "version": "0.3.0",
  "messages": [
    { "id": "julix.msg.save-failed", "level": "error", "from": "page",
      "title": "Couldn't save {name}", "detail": "{error} · the text stays in the editor",
      "params": { "name": "the script's file name", "error": "why, in the system's words" },
      "meaning": "Julix couldn't write the script to disk. What you typed is still in the editor.",
      "fix": "Check that the folder is still there and writable; Julix tries again after your next pause." }
  ] }
```

- `id`: the message's help id (also in `help-ids.json`).
- `level`: `error`, `warning`, `info` or `done`.
- `from`: `page` (a toast, notice or dialog the page shows), `server` (the app's server sends it) or `kit` (the
  kit shows it the same in every app; its id is `kit.msg.<name>`).
- `title`, `detail`: the text as shown, `{name}` where a value goes; `detail` may be absent.
- `params`: what each `{name}` holds.
- `meaning`: what it means; `fix`: what to do. Plain sentences, for the Messages page.

The platform's own messages (the CLI, paperboatd, the Launcher) come from the `paperboat` repository, which holds two
apps' exports, each in its own folder: `docs/export/paperboat/` (`"app": "paperboat"`: the CLI and paperboatd) and
`docs/export/launcher/` (`"launcher"`: the Launcher's own UI). `runDocsExport({ root, entry, dir })` writes to `dir`
in place of `<root>/docs/export/`.
