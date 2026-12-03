# scripts

| script | what | when |
| --- | --- | --- |
| `lint-workflows.sh [<workflow>...]` | lint `.github/workflows/*.yml`: actionlint when installed, else a YAML parse | CI, on every pull request; before you push a workflow change |
| `marks.py` | writes `src/marks.ts`: each app's mark at rest as a small data URI (the morph's card draws it in its first frame) | `npm run marks`, after a mark changes or an app's marks folder is added |
| `check-marks.sh` | fails when `src/marks.ts` is not what `marks.py` writes (pixels compared) | CI, on every pull request |
| `icons.py` | writes `src/icons.ts` from the icon registry | `npm run icons` |
| `fonts.py <SchibstedGrotesk[wght].ttf>` | writes `src/fonts/schibsted-grotesk.woff2`: the Latin subset, and a `tnum` that keeps only the digits (fontTools) | after a new Schibsted Grotesk release; `test/fonts.test.ts` checks the result |
