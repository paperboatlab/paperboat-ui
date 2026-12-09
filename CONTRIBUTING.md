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
- **Node-only modules** (`*-server.js`, `exportFiles.js`, `webparts/build.js`) are plain JavaScript with a `.d.ts`
  beside them; change both together.
- **Issue references** name the repository: `paperboat-ui#119`, `paperboat#258`.

## Before a pull request

Run `npm run typecheck`, `npm test` and `npm run docs:export -- --check`. A new component or state gets a place on a
`demo/` page. A change to a subpath or to how the code is laid out updates [ARCHITECTURE.md](ARCHITECTURE.md) in the
same pull request.
