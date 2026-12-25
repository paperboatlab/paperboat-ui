// The docs export the docs window's tests and demo read (paperboat-ui#380): the reader's guide (readerGuide.ts) as
// Malachite's site export would write its `reader/help.json` and `reader/contents.json` (docs/export.md). The lag block
// is documented by a heading of "Wiring a station", the canvas by "Placing blocks"; the Scope block by no note.
import type { ReaderContentsFile, ReaderHelp } from "../../src/help/docsWindowModel.ts";
import { GUIDE } from "./readerGuide.ts";

export const HELP_JSON: ReaderHelp = {
  schema: "malachite-reader-help/1",
  help: {
    "simplicial.panel.canvas": "stations/placing",
    "simplicial.block.lag": "stations/wiring#lag",
    "simplicial.msg.not-saved": "stations/placing",
  },
};

export const CONTENTS_JSON: ReaderContentsFile = {
  schema: "malachite-reader-contents/1",
  contents: GUIDE as ReaderContentsFile["contents"],
};

/** The export's files by their path in it, as the window reads them. */
export const EXPORT_FILES: Record<string, unknown> = {
  "reader/help.json": HELP_JSON,
  "reader/contents.json": CONTENTS_JSON,
};
