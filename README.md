> [!NOTE]
> Versions before 1.0.0 are pre-release software and may change.

<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/banner-dark.webp">
    <img src=".github/readme/banner-light.webp" width="288" alt="Paperboat UI">
  </picture>
</h1>

`@paperboatlab/ui` is the Paperboat look as React components: the design tokens, the window frame, keys, menus,
dialogs, toasts, help, and the larger parts every app shares (the file tree, the code editor, the node canvas, plots,
the 3D stage, the package and toolkit pages). Every [Paperboat](https://github.com/paperboatlab/paperboat) app uses it:
the Launcher, Simplicial, Articula, Julix and Malachite. It holds no logic specific to one app.

## Build, run and test

Node 22. The source is TypeScript, shipped without a build step.

```sh
npm ci
npm run typecheck
npm test            # browser tests need Chromium, else they skip
npm run demo        # builds demo/out/; serve demo/ (python3 -m http.server -d demo) and open index.html
npm run docs:export # rewrites docs/export/; CI runs it with -- --check
```

CI ([ci.yml](.github/workflows/ci.yml)) runs these on every push and pull request, plus the checks in
[scripts/README.md](scripts/README.md). A `v*` tag publishes the package to GitHub Packages.

## Where next

- [docs/using.md](docs/using.md): install the package and wire it into an app (styles, accent, server code, web parts).
- [ARCHITECTURE.md](ARCHITECTURE.md): the map of the code, and where to make common changes.
- [CONTRIBUTING.md](CONTRIBUTING.md): conventions and what to check before a pull request.
- [ui-example.html](ui-example.html): every token, pattern and component, drawn.
- [docs/export.md](docs/export.md): what each app exports for its docs.
- [docs/reader.md](docs/reader.md): Malachite reader's frame and parts, the docs site's guides, versions and search across guides, and F1's docs window (`@paperboatlab/ui/reader`).
- User docs for Paperboat and its apps: <https://paperboatlab.org/paperboat/>.

## Licence

GNU General Public License version 3 (see [LICENSE](LICENSE)). Codicons: CC BY 4.0, Microsoft.
