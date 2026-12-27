// Paperboat's list in a page: asked of the app's own server when the page opens, and again when Paperboat says that it
// changed (`list.changed`). Never on a key, and never from the network. The rows stay while it is read again. With no
// answer (a Paperboat before 0.16.1) there are none, and no error; then it is asked once more when the search opens. A
// search that opens while an answer is still on its way waits for it.
import { useCallback, useEffect, useRef, useState } from "react";
import { engineEventOf } from "../runtimes/engineNotices.ts";
import { type ListRow, listRowsOf } from "./listItems.ts";

/** Listens to what the app's server tells the page, as `useEngineNotices` does; returns the stop. */
type Listen = (on: (event: unknown) => void) => () => void;

export function usePaperboatList(
  /** The rows as the app's server gives them; it may fail. A guest's page asks the share, which gives a guest's rows. */
  read: () => Promise<unknown>,
  listen: Listen,
  /** The search is open. */
  searching: boolean,
): { rows: ListRow[]; ask: () => void } {
  const [rows, setRows] = useState<ListRow[]>([]);
  const reading = useRef(read);
  reading.current = read;
  const asked = useRef(0);
  const answered = useRef(false);
  const coming = useRef(false); // the last one asked has not come back
  const ask = useCallback(() => {
    const n = ++asked.current;
    coming.current = true;
    const got = (said: unknown) => {
      if (n !== asked.current) return; // the last one asked: an answer can overtake another
      coming.current = false;
      if (!Array.isArray(said)) return;
      answered.current = true;
      setRows(listRowsOf(said));
    };
    reading.current().then(got, () => got(undefined));
  }, []);
  useEffect(() => ask(), [ask]);
  useEffect(() => listen((e) => engineEventOf(e)?.event === "list.changed" && ask()), [listen, ask]);
  useEffect(() => {
    if (searching && !answered.current && !coming.current && asked.current) ask();
  }, [searching, ask]);
  return { rows, ask };
}
