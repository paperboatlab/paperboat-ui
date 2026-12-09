# scripts

| script | what | when |
| --- | --- | --- |
| `lint-workflows.sh [<workflow>...]` | lint `.github/workflows/*.yml`: actionlint when installed, else a YAML parse | CI, on every pull request; before you push a workflow change |
| `marks.py` | writes `src/icons/marks.ts`: each app's mark at rest as a small data URI (the morph's card draws it in its first frame) | `npm run marks`, after a mark changes or an app's marks folder is added |
| `check-marks.sh` | fails when `src/icons/marks.ts` is not what `marks.py` writes (pixels compared) | CI, on every pull request |
| `icons.py` | writes `src/icons/iconSet.ts` from the icon registry | `npm run icons` |
| `fonts.py <SchibstedGrotesk[wght].ttf>` | writes `src/fonts/schibsted-grotesk.woff2`: the Latin subset, and a `tnum` that keeps only the digits (fontTools) | after a new Schibsted Grotesk release; `test/fonts.test.ts` checks the result |
| `graph-record.ts [--before <ref>] [--sizes 200,1000,3000] [--themes light,dark] [--out <dir>]` | films the note graph on generated hubs frame by frame in headless Chromium (`demo/graph.html?frames`): the opening breath, a drag, the rest; with `--before`, that ref's force layout too | before and after a change to `src/graph/` (malachite#253) |
| `reader-example.ts [--page]` | writes `demo/reader-section.html`, the Reader section of ui-example.html (§16): the kit's Reader drawn from `demo/reader.tsx` in headless Chromium, wide and at 480 px, and F1's docs panel from `demo/docs.tsx`, with the CSS rules that match it; the design documents hub's `brand.jl` reads it; `--page` also writes it into this repo's `ui-example.html` | after a change to `src/reader/` or the parts it stands on |
| `results-example.ts [--page]` | writes `demo/results-section.html`, the Results plot section of ui-example.html (§17): the kit's `ResultsPlot` drawn from `demo/results.tsx` in headless Chromium (compared with the cursors on, linked x, the picker, x–y and fft, and at 480 px), each canvas as an image in each theme, with the CSS rules that match it; the design documents hub's `brand.jl` reads it; `--page` also writes it into this repo's `ui-example.html`, with its page in the nav | after a change to `src/plot/ResultsPlot.tsx`, `src/plot/resultsplot/` or the parts they stand on |
| `graph-gif.py <films dir> [scale]` | makes a GIF per film from `graph-record.ts`'s frames, before and after side by side (Pillow) | after `graph-record.ts` |
