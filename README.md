<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/banner-dark.webp">
    <img src=".github/readme/banner-light.webp" width="288" alt="Paperboat UI">
  </picture>
</h1>

The Paperboat look as React components (`@paperboatlab/ui`): the design tokens, keys, pills, the
spinner, the rail and the page rail (both a tab bar at the bottom below 860 px), panels (and `usePanelFit`: in a narrow window the side panels fold so the main view keeps its width, a folded one opened again lying over it; an app declares its panels' widths, its main view's least width, what else the row takes and its rail's width (`rail`, none below `RAIL_BREAK`), spreads `fit.panel(id)` on each side Panel and shows or hides through `fit.toggle(id, hide?)`; `panelOverlayOpen()` for a main view's own Esc), dialogs (`AskDialog`: the one that asks for a word or a yes, its `note` live under the field when it is a function of the value; `full`: over the whole window; `foot`: a muted line at the keys' left; `ChoiceList`: rows to tick or choose one of, the name over its line, one line each with an icon, or picked with the chosen row tinted, under group heads and a find well, `demo/index.html?choices=stack` and `?choices=pick`), popovers (`Popover`: hung from a key, floating out to the page), menus (`MenuKey`: a key that opens one; `SplitKey`: one key in two parts, the main press the usual thing and its caret a menu of the other ways, one Tab stop, Alt Down opens it) and the menu bar (in a window too narrow for the bar's keys, `useBarFit` on the bar (`data-fit`, `[data-fit~="icons"]`): icons only, measured, the menus one Menu key that Alt or F10 opens, a key's `.bar-label` gone from view, the wordmark last, and each icon-only key named in the kit's tooltip, `.bar-tip`. An app only declares: the parts that fold before that, in order, `data-bar-fold="1"`, `"2"`… (their `.bar-label`s go from view, their `.bar-icon`s show; `WorkspaceWell`'s `barFold` gives up the well's width), and its least width, `useBarFit({ least })`), toasts (`useToasts`, with `fail` for "Couldn't do that" and `copy` for "… copied"), the theme picker, the floating
search (`fuzzy`; a library's find ranked by `rank`) (`footer`: a preview line for the selected result), the app marks with their idle fold (`marks/<app>/`; `icon.png`, 512 px with its tile at 448, is the window and desktop icon; an app the kit has no mark for shows its own icon, `AppMark`'s `icon`, at the mark's size and corner with no fold, and with none the Paperboat mark: `hasMark`), the file tree (`/files`, and a path's type: `extOf`, `mediaOf`, `fileIconFor`; undo in Files: `useFileHistory` over the app's `FileOps` (move, trash, restore), its toasts with Undo, `fileStepMenu`, Ctrl Z in the tree through `FileActions.onUndo`, ↑ ↓ between rows, and in a tree given `onSelect` several rows chosen with Shift and Ctrl or Cmd click, Shift ↑ ↓, Ctrl Space, Ctrl A and Escape (the app's `menu(entry, chosen)`, also through `HubFiles`; the chosen rows are the selected rows, a plain press chooses nothing more), and `undoFocus` and `editUndoLabels` for Edit › Undo, "Undo move of fit.jl" or "Undo typing"; a step refused partway puts back what it had done, so a refusal changes nothing, and its toast turns into what happened; the trash list `Trash`, the same in every app: Restore, Delete forever and Empty trash, the last two asking first, and as Files › ⋯ › Trash (n)… opens it: `TrashDialog` (the folder and `keptWords` beside the title), `FilesMoreKey` and `trashMenuItem`; `demo/parts.html?trash`), plots, the Scope, the instrument frame and the Board's instruments (graph, display, lamp, switch, choice, speaker, image; `/plot`,
`/scope`), the 3D stage (`/stage`: scene entities on three.js, the view cube, axes, a floor grid), help, messages, the console, numbers and sizes as they read (`formatNumber` with the true minus, `formatBytes`, `minus`), the run dock, the run notch (`Notch`: its key at rest as data, `NotchPeek`; its parts `NotchSep`, `NotchTime`, `NotchChip`, `NotchError` (a failure that keeps 16 characters until the last drop, `tight`; `demo/parts.html?failed`); `useTicker`, a run's clock; and what a narrow notch drops, `drops`), the runtimes key (`RuntimesKey`; `sessionRuntime` and `useRuntimesPeek` for paperboatd's sessions), an example opened read-only (`ExampleBanner`, a package's with its package after the name), keys held a moment and given to what takes the focus next (`holdKeys`), Ctrl+K's examples (`exampleCommands`: a package's with its package, then those of packages you don't have, `examples-to-install`) and the offer to install one (`ExampleOffer`, what it adds from the dry run with `offeredAddons`, `installOffer` from `example open --json`; `demo/example.html?offer`), the splash, the terminal's spinner and colours (`/glyphs`, `/palette`: no React, for the CLI), the value table, the variables list (`VariableList`, `typeLine`) the package panel and the Packages page's parts (`/packages`: the package row and list grouped by who installed it (Your apps first: the packages that bring an app, `appOf`, with their app's mark or icon), a package's own icon with the generic fallback, the head with the Comes with badge, the add-on table, the example row with its app's icon, the facts with Used by, the pinned note, the doctor list and `LicenceBadge`, the From hub badge; `demo/packages.html`; what a file needs, `NeedsNotice` with `needWords` over `paperboat package check`'s rows (Install all from two, from one with `allFrom={1}`: a hub's), `useNeeds` for its state (rows per file or hub, the installs one after another with each row's words, a refusal in `refusedWork`'s words kept while unmet, checked again, hidden until asked again), and `MakePackageDialog` with `defaultLicence` (a name the CLI refuses, refused first with why, `packageNameWhy`; the name taken, `taken`; the Launcher's files under their folders, `byFolder`), and an app's Make a package from these… whole (`MakePackage`: the dry run, the make into a folder or the hub, Install it for me now, the toast with Show in Packages and Save as .pbpkg… (make's version, and what install says it put in: `MakeCalls.install`'s count, none a warning), the name-taken warning from the dry run's `installed` (`makeTakenFrom`), Add files… when the app lists `others` (`makeAddedFiles`), `pick` for files offered none chosen, over the app's own `MakeCalls`; its words `makeFilesOf`, `makeBecomesOf`, `makeItem`); `demo/needs.html`, `?make=app`, `?make=launcher`, `?make=taken`), toolkits and their blocks (`/toolkits`: the list with its install pills (a toolkit may bring its own icon, `Toolkit.art`), a toolkit's head and cards, block cards and their search; the Launcher's Toolkits page and Simplicial's block library), the one file workflow (`/workspace`: the Start page, an open on its way (`useOpening`), the File menu's commands, the workspace well, Open asks, Unsaved, a typed path, the Paperboat window's `shell()`, the shared `recent.json` and `settings.json` shapes, `settings.json` through an app's own server with `httpSettingsIO` (to that server only, `serverFetch`) and its event stream `eventStream`, and `ServerGone`, the notice of a window whose server stopped (nothing answers, `serverStopped`) or another took the place of, the window held meanwhile (`holdWindow`: no command but Reload and Close window, `commandsHeld`): the server's `{type: "server", id}` first on each connection, `onServerReplaced`; a socket's hello told with `heardServer`, `ServerGone` over several servers, `serverFetch` naming the server it asks (`SERVER_HEADER`, which another server refuses), and `watchServer`, who answers a socket that ended; `demo/hub.html?show=gone`), the window keys (`WindowKeys`: in a Paperboat window the bar is the title bar), export and import (`TransferDialog`: the kinds an app writes out or reads in, their options, where it goes and the same as a terminal command; `transferMenu` for Export as ▸ and Import ▸), the hub (`/hub`: Connect to a hub, the Settings pane, our picker over the workspace's hub with its By station view), flow files (`/flowfile`: a Simplicial `.psf`'s shape and `parseFlow`, a subsystem or story `.pss`'s and `parsePss`, the check Simplicial opens one with and Malachite draws one with), the note graph (`/graph`: Obsidian's graph on a canvas, a d3-force layout that clusters linked notes and is kept per hub), math (`mathHtml`, `loadMath`: KaTeX, fetched the first time math shows), media (`/media`: a video and sound player, an image editor that crops and rotates), annotations (`/annotate`: the marks drawn over a screenshot for the docs, `Marker`, `MarkArrow`, `MarkBox`, `MarkFocus`, `MarkCallout`, `MarkRedact`, their geometry and `marksSvg`, in the accent of the app the screenshot shows and its theme: `.pb-marks` and the `--mark-*` tokens, `.mark` for a legend; ui-example.html §15), the node canvas on React Flow (`@paperboatlab/ui/canvas`: wire routing,
layout, ports, snapping, undo; and `FlowPreview`, a flow file drawn read-only without React Flow; for a flow shown inside a document, `@paperboatlab/ui/flowpreview` brings it alone), and the code editor (`@paperboatlab/ui/editor`: languages in
`src/editor/lang/` — Julia, Python, Modelica, JSON, TOML, Markdown, plain text — and its themes
in `src/editor/themes/`: Fleet by default, and Paperboat; the tab strip `EditorTabs`, the tab menu's rules in `src/editor/tabs.ts`; preview tabs as in VS Code: `openTab` shows a file opened to look at it in the strip's one italic preview tab, which the next one replaces, and `keepTab` (an edit, a double click, Pin, Keep open, Enter on the shown preview) keeps it; Settings › Editor › Preview tabs turns them off; a file keeps its undo while other files show: one `DocStates` per window, given to `Editor` with the file's `path` (and to the canvas's `useUndo`), `reloadText` for a change from elsewhere, as one step to undo; the editor that shows a file is live in it, so the host's `rename` and `drop` reach it before its tab closes; a file opened and left unchanged is kept too, for its scroll and caret). Every [Paperboat](https://github.com/paperboatlab/paperboat) app uses it
(the Launcher, Malachite, Simplicial, Articula, Julix). It holds no app logic. It replaces
[paperboat-shared-legacy](https://github.com/paperboatlab/paperboat-shared-legacy).

**The UI example:** [ui-example.html](ui-example.html) draws every token, pattern and component from
`src/tokens.css`, the one source; read it before designing any app UI (generated by
`files/rebrand/logogen/src/brand.jl` in the design hub's `UI kit and design system`, [cyyth/paperboat_design_documents](https://github.com/cyyth/paperboat_design_documents)).
The plan: the hub's `Rebrand rules` note · **Icons:** one registry, the hub's
`UI kit and design system/files/rebrand/icons.toml`; `npm run icons` writes `src/icons.ts` from it (`REBRAND=<folder>` for another checkout).

## Use

```sh
echo "@paperboatlab:registry=https://npm.pkg.github.com" >> .npmrc
npm install @paperboatlab/ui
```

```tsx
import "@paperboatlab/ui/tokens.css";
import "@paperboatlab/ui/ui.css";
import { Key, Rail, ThemePicker } from "@paperboatlab/ui";
```

A list of things with one of them in detail (the Launcher's pages, the block library) is `ui.css`'s `.item-list`,
`.item-row`, `.item-mark`, `.detail-head` and `.detail-card`; the Toolkits components draw with them.

Each app sets `data-app` on `<html>` (`paperboat`, `simplicial`, `articula`, `julix`, `malachite`) for
its accent.

Part of a page in the other theme, whatever the page's (a light and a dark preview side by side), takes
`.theme-light` or `.theme-dark` from `tokens.css`: every token that theme changes, at its value there, and the
app's accent in it. Never copy a theme's tokens into an app.

**Server code:** `@paperboatlab/ui/trash-server` is Node only, for the apps' servers, never a page, and plain JavaScript
(`src/trash-server.js` with its types in `trash-server.d.ts`: Node won't strip a package's types, and the servers run
without a bundle): the trash every
app writes (`<trash>/<id>/<path>` with `trashed.json`), restore beside a newcomer as "name (restored)", delete
forever, clearing old entries (`FolderTrash`), and the disk check undo in Files relies on (`stampOf`,
`moveChecked`, and `FolderTrash.move` for a server's move route, which always keeps the trash out; `TrashError` with its reason and HTTP status). It never reaches outside the folder: symlinks are
resolved, a path into the trash itself is refused, restore moves only what was trashed, and an entry whose
`trashed.json` names a path outside it is refused.
`@paperboatlab/ui/app-server`, the same kind of code: `serverHello()`, the `{type: "server", id}` a server writes
first on each event-stream connection (`ServerGone` in its pages), and `reveal(dir)`, a folder in the OS file
manager started without the session's `PAPERBOAT_SESSION`, so paperboat's session stop leaves the user's file manager alone.

**Web parts** (`@paperboatlab/ui/webparts`): the UI that toolkits installed beside an app bring (a Board face, a panel),
loaded by its page at start. `loadWebParts({ list, host })` asks the page's own server for the list (`[{ name, js, css? }]`),
links each part's CSS, imports its bundle and calls its `register(host)` in the list's order; await it before drawing
what the parts register into. It takes only files the same server serves under `<list>/<name>/` (`webPartUrl`), never
a URL from elsewhere, and a part that fails is named in the result while the rest load. A part's bundle keeps
`WEB_PART_SHARED` external (React and the kit's faces); the page supplies its own copies through an import map:
`sharedModules` from `@paperboatlab/ui/webparts/build` (build code, Node only, plain JavaScript like the server code)
gives the page's esbuild build an entry per shared module (`shared/<specifier>.js`, `WEB_PART_SHARED` unless told, with `splitting: true`, so the
page and its parts share one copy) and the `<script type="importmap">` for its index.html.

## Check

```sh
npm ci
npm run typecheck
npm test
npm run demo        # every component, light and dark: serve demo/ and open index.html
npm run docs:export # docs/export/: what the kit gives every app's docs (docs/export.md)
```

What CI runs besides npm, and when to run it: [scripts/README.md](scripts/README.md).

## CI

[ci.yml](.github/workflows/ci.yml) typechecks and tests every push; a `v*` tag publishes the package to
GitHub Packages.

## Licence

GNU General Public License version 3 (see [LICENSE](LICENSE)). Codicons: CC BY 4.0, Microsoft.
