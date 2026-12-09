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
- A list with one item shown in detail (the Launcher's pages, a block library) uses `ui.css`'s `.item-list`,
  `.item-row`, `.item-mark`, `.detail-head` and `.detail-card`.

## Server code

Four modules are for an app's Node server or build, never a page. They are plain JavaScript with types beside them,
because Node does not strip types inside a package and the servers run without a bundle.

- `@paperboatlab/ui/trash-server`: the trash every app writes (`<trash>/<id>/<path>` with `trashed.json`), restore,
  delete forever, clearing old entries (`FolderTrash`), and the disk check that undo in Files relies on (`stampOf`,
  `moveChecked`, `FolderTrash.move`; a refusal is a `TrashError` with its reason and HTTP status). It never reaches
  outside its folder: symlinks are resolved, a path into the trash itself is refused, restore moves only what was
  trashed, and an entry whose `trashed.json` names a path outside it is refused.
- `@paperboatlab/ui/app-server`: `serverHello()`, the `{type: "server", id}` a server writes first on each
  event-stream connection (the page's `ServerGone` uses it), and `reveal(dir)`, which opens a folder in the OS file
  manager outside the Paperboat session, so stopping the session leaves the file manager open.
- `@paperboatlab/ui/messages-server`: the message catalogue's lookups, the same on the page and the server
  ([export.md](export.md)).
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

## Docs

An app's reference pages (keys, Ctrl K commands, settings, messages, help ids) are generated from its code by the
kit's docs export: [export.md](export.md).
