// The types of docs-offline.js (`@paperboatlab/ui/docs-offline`): an app's CI, Node only, in plain JavaScript.
import type { Locator, Page } from "playwright-core";

/** What an app's own steps work with. */
export type DocsOfflineTools = {
  page: Page;
  /** The page as the reader draws it. */
  doc: Locator;
  /** The export's address, ending in "/". */
  base: string;
  /** Waits until the address, or its pathname, ends with `to`. */
  at: (to: string, part?: "href" | "pathname") => Promise<void>;
  /** Fails unless the heading the selector finds in `doc` comes to stand at the top of the view. */
  landed: (heading: string) => Promise<void>;
  /** Runs a step, and keeps under `what` how it failed. */
  step: (what: string, run: () => Promise<void>) => Promise<void>;
};

/** What an app hands in: its own pages and words. A place is "page.html" or "page.html#heading". */
export type DocsOfflineApp = {
  /** The contents rows to press in turn and the page they end on, whose title the last row names. A string is a part of
   *  a row's text, in any case. */
  contents: { rows: string | RegExp | (string | RegExp)[]; page: string };
  /** Words to search for, and the page found first. */
  search: { words: string; page: string };
  /** A link to a heading: the page it is on, its text, and where it goes. */
  link?: { on: string; name: string | RegExp; to: string };
  /** Help ids, and where each goes. */
  help?: Record<string, string>;
  /** The first part of message ids ("julix"): one message of each lands on its section. */
  messages?: string | string[];
  /** The app's docs folder: every help id of its export/<app>/help-ids.json needs a page. */
  hub?: string;
  /** Addresses reader.js holds and never loads, besides the ones every export has. */
  allow?: RegExp[];
  /** The app's own steps, after the others. */
  steps?: (tools: DocsOfflineTools) => Promise<void>;
};

/** Checks that the export in `folder` (a script's first argument) reads with no connection: its files load nothing from
 *  another host, and its reader, in Chrome with every other host refused, goes where `app` says. It says each step, and
 *  throws, naming each fault, when something is wrong. playwright-core is the app's own dependency. */
export function docsOffline(folder: string | undefined, app: DocsOfflineApp): Promise<void>;
