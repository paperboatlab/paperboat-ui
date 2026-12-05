# Instructions for AI agents

This repository is part of Paperboat (`paperboatlab`). Its rules, architecture and design system are not
kept here: they live in the **Paperboat design documents hub**, a Malachite hub of plain Markdown notes and
the one source of truth for design and agent guidelines (it replaces `agent-docs`).

- **Where:** `../paperboat_design_documents/` beside this checkout; on GitHub
  [cyyth/paperboat_design_documents](https://github.com/cyyth/paperboat_design_documents) (private: ask the owner for access).
- **Read first:** `Agent guidelines/Coding agents start here.md`, then `Agent guidelines/Agent rules.md`
  and `Owner's design rules.md`. They say what else to read for the task at hand.
- **Plans:** write every plan, design or RFC first as a note in the hub (`How we write plans.md`) and link
  it from the GitHub issue.
- `[[Name]]` in a note is the file `Name.md` somewhere in the hub.

The short version, in case the hub is not at hand:

- Never add AI attribution anywhere: no `Co-Authored-By` trailer, no "Generated with" line, in commits,
  PRs, issues or code. Commit subjects are one short imperative line.
- Never commit, push, paste or log a key, token, password or credential.
- Work on a branch, land it by PR, and run this repository's own checks before calling work done.

## This repository

The UI kit, `@paperboatlab/ui`: a rebrand rule lands here, with its demo (`npm run demo`, light and dark),
before an app uses it. Its checks are `npm run typecheck` and `npm test`. The icon registry it draws from is
the hub's `UI kit and design system/files/rebrand/icons.toml` (`npm run icons` regenerates `src/icons.ts`).
