# Contributing

Start with [ARCHITECTURE.md](ARCHITECTURE.md) to find where a change goes. Issues and plans are tracked in
[paperboatlab/paperboat](https://github.com/paperboatlab/paperboat/issues) and in this repository.

## Conventions

- **Pure half and component.** Logic that can be tested without a browser (rules, geometry, words) goes in a
  lower-case `.ts` file; the upper-case `.tsx` beside it only draws (`notch.ts` and `Notch.tsx`). Test the `.ts`.
- **One opening comment per file** saying what it is and why, in plain words. Exported functions and props get a
  one-line comment on what they do.
- **Tokens, not values.** Styles use the semantic and component tokens in `src/tokens.css`, never a raw colour.
- **Generated files are not edited by hand:** `src/icons.ts`, `src/marks.ts` and `docs/export/`
  (see [scripts/README.md](scripts/README.md) and [docs/export.md](docs/export.md)).
- **Node-only modules** (`*-server.js`, `export/files.js`, `webparts/build.js`) are plain JavaScript with a `.d.ts`
  beside them; change both together.
- **Issue references** name the repository: `paperboat-ui#119`, `paperboat#258`.

## Checks

Run `npm run check` before every commit. It checks the format, lints and type checks in a couple of seconds, offline,
and CI runs the same command. `npm run format` rewrites the files into the format; `npm run lint:fix` applies the
safe lint fixes. The rules are in `biome.jsonc`: a lint error fails, a warning is the baseline still to fix.

## Before a pull request

Run `npm run check`, `npm test` and `npm run docs:export -- --check`. A new component or state gets a place on a
`demo/` page. A change to a subpath or to how the code is laid out updates [ARCHITECTURE.md](ARCHITECTURE.md) in the
same pull request.
