// The types of docs-site.js (`@paperboatlab/ui/docs-site`): build code, Node only, in plain JavaScript.

/** The released Malachite whose reader every app's docs are read in, by its version and its file's sha256. */
export const READER: { version: string; sha256: string };

/** Exports the app's docs folder `docs` (a Paperboat hub) into the folder `to`, as the docs of `version`: what F1 opens
 *  with no connection. The Malachite that does it is READER's, fetched once into the user's cache (`paperboat-docs`) and
 *  checked against its sha256; MALACHITE=<a built checkout or an unpacked release> uses that one instead. It throws,
 *  and so stops the build, when a page is wrong (named on stderr) or the file fetched isn't READER's. Where the file
 *  can't be fetched it says so and writes nothing, except with CI set: there it throws, as nothing ships without docs. */
export function docsSite(docs: string, to: string, version: string): Promise<void>;
