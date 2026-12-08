# What the apps export for the docs

Each app writes five JSON files that the docs build reads, so the reference pages (Shortcuts, Ctrl K
commands, Settings, Messages, and every help id of the Interface reference) are generated from the code and
can't drift. The kit builds them (`src/export.ts`); an app's `npm run docs:export` calls it with the app's own
command list, menus and message catalogue and writes them to `docs/export/` in the app's repository.

Every file starts with the same head:

```json
{ "schema": "paperboat-keys/1", "app": "julix", "version": "0.3.0" }
```

- `schema`: the shape's name and its number. A change that drops or renames a field raises the number.
- `app`: the app's manifest name (`julix`, `malachite`, `articula`, `simplicial`, `launcher`).
- `version`: the app's version as in its `package.json`.

The files are committed. The docs build reads them at the release's tag for `/docs/<app>/<version>/`
and from `main` for `/docs/<app>/next/`. CI runs `npm run docs:export -- --check`, which fails when a file
differs from what the code makes now.

## Help ids: `help-ids.json` (`paperboat-help-ids/1`)

```json
{ "schema": "paperboat-help-ids/1", "app": "julix", "version": "0.3.0",
  "ids": [
    { "id": "julix.panel.figure", "kind": "panel", "title": "Figure" },
    { "id": "julix.dialog.settings", "kind": "dialog", "title": "Settings" },
    { "id": "julix.msg.read-only-folder", "kind": "message", "title": "This folder is an example" }
  ] }
```

- `id`: `<app>.<kind>.<name>`, kebab-case `<name>`; stable: once shipped, an id is never renamed or reused.
- `kind`: `panel`, `dialog`, `page` (a whole view, as Start) or `message`.
- `title`: what the app calls it, as shown.

Every id the app uses is here and every id here is used (a test in the app). The docs build fails when an id
has no page: a `panel`, `dialog` or `page` in the Interface reference, a `message` in Messages.

**Where F1 and Learn more go:** `https://paperboatlab.org/docs/<app>/<version>/help/<id>.html`, `<version>`
being `next` for a build that isn't a release. The docs build writes one small page per id there, which
redirects to the section that documents it, so the docs can move a section without the apps changing.

## Key bindings: `keys.json` (`paperboat-keys/1`)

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
- `menu`: the menu it sits in, by its label; `null` for one in no menu.
- `where` it applies: `window` (anywhere in the window), or only while the focus is in `editor`, `files`,
  `console`, `canvas`, `debug` (a debug run waits) or `dialog`.

## Ctrl K commands: `commands.json` (`paperboat-commands/1`)

```json
{ "schema": "paperboat-commands/1", "app": "julix", "version": "0.3.0",
  "commands": [
    { "id": "kernel.run", "label": "Run the script", "menu": ["Kernel"], "keys": ["F5", "Ctrl Shift Enter"] },
    { "id": "files.makePackage", "label": "Make a package from these…", "menu": [], "keys": [] }
  ] }
```

- `id`, `label`: as the registry has them; a label that names the open file is exported as it reads with none
  open ("Run the script").
- `menu`: the menu path, outermost first (`["View", "Theme"]`); `[]` for one only Ctrl K lists.
- `keys`: its shortcuts, as in `keys.json`.
- Commands Ctrl K leaves out (`quiet`) and those made from data (one per example) are not listed.

## Settings: `settings.json` (`paperboat-settings/1`)

```json
{ "schema": "paperboat-settings/1", "app": "julix", "version": "0.3.0",
  "settings": [
    { "key": "editor.fontSize", "type": "number", "default": 12.5, "range": [8, 32],
      "app": "all", "page": "Editor", "section": "Look", "label": "Size" },
    { "key": "editor.keymap", "type": "string", "default": "standard", "values": ["standard", "vim", "helix"],
      "labels": ["Standard", "Vim", "Helix"], "app": "all", "page": "Editor", "section": "Keys", "label": "Keys" }
  ] }
```

- `key`: the key in `$PAPERBOAT_HOME/settings.json`.
- `type`: `string`, `number`, `boolean` or `object`.
- `default`; and what it takes: `values` (one of them, with their `labels` as Settings shows them when it
  has them) or `range` (a number from, to); neither: any value of its type.
- `app`: the app that owns it, `all` for every app's (General, Editor).
- `page`, `section`, `label`, `hint`: where Settings shows it and its words.
- An app's file holds the settings it shows: every app's, and its own.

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
- `from`: `page` (a toast, notice or dialog the page shows) or `server` (the app's server sends it).
- `title`, `detail`: the text as shown, `{name}` where a value goes; `detail` may be absent.
- `params`: what each `{name}` holds.
- `meaning`: what it means; `fix`: what to do. Plain sentences, for the Messages page.
