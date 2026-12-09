# Architecture

A map of `@paperboatlab/ui` for a new contributor: what each folder and file group owns, how the pieces connect, and
where to make the common changes. Every source file starts with a comment that says what it is; read that next.

## Folders

| Path | What it holds |
| --- | --- |
| `src/` | The kit. Shared components and their pure logic sit flat at the top; larger areas have a folder each. |
| `src/<area>/` | One area per folder, each published as its own subpath (table below), with an `index.ts` that lists its exports. |
| `src/fonts/`, `src/marks/` | Font files, and each app's mark (`marks/<app>/`: the fold frames, `rest.webp`, `icon.png`). |
| `test/` | `node --test` files. Flat for the top of `src/`; `canvas/`, `editor/`, `plot/` and `stage/` mirror their folders. |
| `demo/` | Pages that draw the components in light and dark: one `.html` with one `.tsx` each, built by `npm run demo` into `demo/out/` (and the marks into `demo/marks/`, beside the pages, where AppMark looks for them as in an app). |
| `scripts/` | Generators and CI checks; [scripts/README.md](scripts/README.md) says what each does and when to run it. |
| `docs/` | [export.md](docs/export.md): what every app exports for its docs; `export/`: the kit's own export (generated). [using.md](docs/using.md): wiring the kit into an app. |
| `ui-example.html` | Every token, pattern and component drawn from `src/tokens.css`. Generated outside this repository (see "Where to change"). |

## Subpaths

What an app imports. `package.json`'s `exports` is the source of truth; the source is TypeScript, shipped as is (no
build step), except the Node-only modules, which are plain JavaScript with a `.d.ts` beside them.

| Import | Source | What |
| --- | --- | --- |
| `@paperboatlab/ui` | `src/index.ts` | The shared components and helpers at the top of `src/` (groups below). |
| `/tokens.css`, `/ui.css` | `src/` | The design tokens, and the components' styles (`ui.css` imports the area styles). |
| `/fonts/*`, `/marks/*` | `src/fonts/`, `src/marks/` | Font files and app marks, by path. |
| `/canvas` | `src/canvas/` | The node canvas on React Flow: wire routing, graph layout, ports, snapping, clipboard, undo, block faces. |
| `/flowpreview` | `src/canvas/preview.ts` | A flow drawn read-only, without React Flow. |
| `/flowfile` | `src/flowfile.ts` | The shapes of Simplicial's flow (`.psf`) and subsystem (`.pss`) files, and their parsers. |
| `/editor` | `src/editor/` | The CodeMirror editor: languages (`lang/`), themes (`themes/`), tabs, settings pane, per-file undo. |
| `/files` | `src/files/` | The file tree and file rail, file types and icons, undo in Files, the trash list. |
| `/workspace` | `src/workspace/` | The one-file workflow: Start page, File menu, workspace well, settings file, the app's server connection, `ServerGone`. |
| `/morph` | `src/workspace/morph.ts` | Opening a file another app owns: this window becomes that app. |
| `/hub` | `src/hub/` | Connect to a hub, its Settings pane, the hub picker. |
| `/packages` | `src/packages/` | The package panel and window, the Packages page's parts, what a file needs, Make a package. |
| `/toolkits` | `src/toolkits/` | Toolkits and their blocks, as lists and cards. |
| `/webparts` | `src/webparts/index.ts` | Loads the UI that installed toolkits bring into an app's page. |
| `/webparts/build` | `src/webparts/build.js` | Node only: the build half of web parts (shared modules and the import map). |
| `/plot` | `src/plot/` | Plots (`Plot2D`, heat maps, scatter, sparkline), colour maps, ticks, the Board's instruments. |
| `/scope` | `src/scope/` | The Scope, the live study instrument (also re-exported from `/plot`). |
| `/stage` | `src/stage/` | The 3D stage on three.js: scene entities, view cube, axes, floor grid. |
| `/graph` | `src/graph/` | The note graph: a force layout on a canvas. |
| `/media` | `src/media/` | The video and sound player, and the image editor (crop, rotate). |
| `/annotate` | `src/annotate/` | The marks drawn over a screenshot, and Screenshot and annotate (Alt S): capture, the annotate window, Save with a scene. |
| `/annotate/core` | `src/annotate/core.ts` | No React, Node-safe: the scene format, anchors, placing marks and the scene runner Shots calls in the page. |
| `/glyphs`, `/palette` | `src/glyphs.ts`, `src/palette.ts` | No React: the spinner as a font, and the tokens as hex, for the terminal UI. |
| `/export`, `/export/files` | `src/export/docs.ts`, `src/export/files.js` | Builds and writes an app's docs export ([docs/export.md](docs/export.md)). |
| `/messages-server` | `src/messages-server.js` | A message catalogue's lookups, for a page and a Node server alike. |
| `/trash-server`, `/app-server` | `src/trash-server.js`, `src/app-server.js` | Node only, for the apps' servers: the trash and disk checks; the server hello, `reveal`, `writeShots` and `servePage` (a web page at `/page/<path>` for the browser). |

## The top of `src/`, by purpose

The files are flat; this is how they group. A lower-case `name.ts` beside an upper-case `Name.tsx` is the pair's pure
half (rules, geometry, words; tested without a browser), and the `.tsx` draws it.

| Group | Files |
| --- | --- |
| Styles and theme | `tokens.css`, `ui.css`, `parts.css`, `split.css`, `theme-transition.css`, `theme.tsx`, `themeTransition.ts`, `scale.ts`, `drawTokens.ts` (the tokens read for drawing on a `<canvas>`) |
| Icons, marks, motion | `Icon.tsx`, `icons.ts` (generated), `fileTypes.ts` (a file's icon by its type), `AppMark.tsx`, `fold.ts`, `marks.ts` (generated), `Splash.tsx`, `Spinner.tsx`, `glyphs.ts`, `palette.ts` |
| Controls | `Key.tsx`, `Pill.tsx`, `controls.tsx` (segmented, tabs, switch), `Select.tsx`, `customValue.ts`, `typeAhead.ts`, `NumberField.tsx`, `ChoiceList.tsx` |
| Window frame and layout | `Rail.tsx`, `PageRail.tsx`, `Panel.tsx`, `Split.tsx` / `split.ts`, `PanelsKey.tsx`, `panelFit.ts`, `focusMode.ts`, `WindowKeys.tsx` |
| Bar, menus, floating surfaces | `Menus.tsx` (the menu bar), `barFit.ts`, `Menu.tsx`, `SplitKey.tsx`, `Popover.tsx`, `dismiss.ts` / `dismiss.tsx`, `holdKeys.ts`, `Dialog.tsx`, `AskDialog.tsx` |
| Commands and search | `commands.ts` (the command list, keys, Ctrl K examples), `Search.tsx`, `fuzzy.ts`, `rank.ts` |
| Settings and storage | `settingsSchema.ts` (every setting, declared once), `editorChoices.ts` (the editor's sizes, fonts and keys), `Settings.tsx`, `toml.ts`, `storage.ts` |
| Feedback | `Toasts.tsx` / `toast.ts`, `catalogue.ts` (the kit's messages), `Messages.tsx` / `messages.ts` (compiler messages), `Console.tsx` |
| Help and docs | `Help.tsx` / `help.ts`, `HelpScope.tsx`, `docs.ts`, `appDocs.ts`, `About.tsx` / `about.ts`, `messages-server.js` |
| Running code | `Dock.tsx`, `Notch.tsx` / `notch.ts`, `RuntimesKey.tsx`, `runtimes.ts`, `runtimesPeek.ts` |
| Values and text | `ValueTable.tsx` / `valueTable.ts`, `VariableList.tsx`, `variables.ts` (and the `Variable` type), `matrix.ts`, `format.ts`, `math.ts`, `katexHtml.ts` |
| Examples, packages, transfer | `ExampleBanner.tsx`, `ExampleOffer.tsx`, `versions.ts`, `Transfer.tsx` / `transfer.ts`, `flowfile.ts` |
| Hooks | `useLatest.ts` (a ref to this render's value, for a callback made once) |
| Server code (Node only) | `trash-server.js`, `app-server.js`, with their `.d.ts` |

## How the pieces connect

```mermaid
flowchart LR
  tokens["src/tokens.css"] --> styles["ui.css and area CSS"] --> page["an app's page"]
  kit["src/ components"] --> page
  page -- "loadWebParts" --> parts["toolkits' web parts"]
  server["an app's server"] -- "trash-server, app-server, messages-server" --> page
  app["the app's commands, menus, messages"] -- "export/docs.ts" --> json["docs/export/*.json"] --> site["docs on paperboatlab.org"]
  registry["icon registry"] -- "npm run icons" --> icons["src/icons.ts"]
  marks["src/marks/"] -- "npm run marks" --> marksts["src/marks.ts"]
```

- **Layers.** The top of `src/` is the base: keys, icons, menus, dialogs, toasts, the setting list, and the data they
  share (file icons, matrix text, the tokens for drawing). It imports no folder; only `index.ts`, which lists the public
  names, and the Node server modules (`app-server.js` takes `annotate/shotRule.js`) do. Area folders build on the base
  and on each other in one direction, never in a loop: `plot` uses `scope`'s sample maths (and re-exports it), `stage`
  uses `plot`'s colour maps, `annotate` the canvas's wire routing, `canvas` the editor's undo states, `hub` and
  `workspace` the file tree, `workspace` the hub picker, and `export` the screenshot commands. What two areas both need
  goes down into the base (`settingsSchema.ts`, `drawTokens.ts`, `fileTypes.ts`, `matrix.ts`), and inside a folder the
  pure file holds the types its component uses (`files/tree.ts`'s `FileEntry`), never the other way round.
- **Styles.** Components use semantic and component tokens from `tokens.css`, never a raw value. `data-app` on
  `<html>` picks the app's accent.
- **Pages and servers.** Everything an app's page imports is TypeScript the app bundles. The modules for a Node server
  are plain JavaScript, because Node does not strip types inside a package and the servers run unbundled.
- **Docs.** Each app's `npm run docs:export` calls `runDocsExport` with its own command list, menus and message
  catalogue; the kit's own export is in `docs/export/`. F1 and Learn more link into the published docs by help id.
  [docs/export.md](docs/export.md) has the file shapes.

## Where to change

| To change | Edit | Then |
| --- | --- | --- |
| A colour, size, space or other token | `src/tokens.css` (the one source) | `ui-example.html` is regenerated from it in the design documents repository |
| An icon | The icon registry (`icons.toml`) in the design documents repository | `npm run icons` (`REBRAND=<folder>` points at another checkout); never edit `src/icons.ts` |
| An app's mark or idle fold | `src/marks/<app>/` | `npm run marks`; CI checks `src/marks.ts` |
| A shared component | Its file at the top of `src/`, its pure half beside it | Export it in `src/index.ts`; show it in a `demo/` page; test the pure half |
| A whole area (editor, canvas, plot…) | `src/<area>/` | Its `index.ts` lists what it exports |
| A new subpath | A folder with an `index.ts` | Add it to `package.json`'s `exports` and to the table above |
| A kit toast or error's words | `KIT_MESSAGES` in `src/catalogue.ts` | `npm run docs:export` |
| A part of the Scope (its window and data, traces, drawing, legend and readout, caption keys and menus, pointer, saves) | `src/scope/`, a file a part (named in `Scope.tsx`'s header); `Scope.tsx` holds the state they share and builds the uPlot. A scope file imports only React, uPlot, its siblings and a few kit files (`test/plot/scope.test.ts` lists them) | `test/plot/scopeBrowser.test.ts` drives it in Chromium; `SCOPE_PIXELS=<file>` hashes the canvas at each step |
| A part of `SceneView` (its entities, plot layers, labels, camera, or picking) | `src/stage/scene/`, a file a part (named in `SceneView.tsx`'s header); `src/stage/SceneView.tsx` builds the scene and fills it | `test/stage/sceneView.test.ts` drives it in Chromium; `SCENE_PIXELS=<file>` hashes the frame at each step, to compare two builds. `test/stage/sceneParts.test.ts` tests picking and the camera's report |
| A part of `Plot2D` (its axes, curves, legend, foot, pointer, or what it draws over uPlot) | `src/plot/plot2d/`; `src/plot/Plot2D.tsx` holds the state they share and builds the uPlot | `test/plot/plot2d.test.ts` drives it in Chromium; `PLOT2D_PIXELS=<file>` hashes the canvas at each step, to compare two builds |
| How a page knows its server stopped or was replaced, and its event stream | `src/workspace/server.ts`; what the user sees, `src/workspace/ServerGone.tsx` | `test/serverGone.test.ts` |
| A setting every app shares | `SETTINGS` in `src/settingsSchema.ts`; Settings pages in `src/Settings.tsx` | `npm run docs:export` |
| A command or key every app gets | `src/commands.ts`, the File menu in `src/workspace/workspace.ts`, focus mode in `src/focusMode.ts` | `npm run docs:export` |
| The docs export's shape | `src/export/docs.ts`, `src/export/files.js` | Update [docs/export.md](docs/export.md) and raise the schema number on a breaking change |
| The trash or disk checks | `src/trash-server.js` and `src/trash-server.d.ts` together | `test/trashServer.test.ts` |

## Tests

`npm test` runs `node --test` over `test/`, with Node's own type stripping. A test file gets three minutes in all
(`--test-timeout`): one that hangs, or leaves a handle open after its tests, fails by name instead of holding CI. Pure
logic is tested directly; components render under jsdom. The browser tests (`*Browser.test.ts`, and a few others) open a
`*.page.tsx` in headless Chromium (found on the path, or `CHROME=<binary>`) through `test/browser.ts`, the one harness
they share: `openChromium` starts it and bundles the page, and its `ev`, `key`, `click`, `resize`, `settle` and `shot`
drive it. They skip when no Chromium is installed (`skip: NO_CHROMIUM`). `npm test` finds every `*.test.ts` under
`test/`, so a new folder of tests runs without a change to the script. `npm run typecheck` (and so `npm run check`)
covers `src/`, `test/`, `demo/` and `scripts/`; `test/css.d.ts` lets a test page or a demo import a stylesheet.
