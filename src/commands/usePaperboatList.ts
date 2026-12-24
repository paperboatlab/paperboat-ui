// Paperboat's list in a page: asked of the app's own server when the page opens, and again when Paperboat says that it
// changed (`list.changed`). Never on a key, and never from the network. The rows stay while it is read again. With no
// answer (a Paperboat before 0.16) there are none, and no error; then it is asked once more when the search opens.
import { useCallback, useEffect, useRef, useState } from "react";
import { type EngineEvent, engineEventOf } from "../runtimes/engineNotices.ts";
import { type ListRow, listRowsOf } from "./listItems.ts";

/** Listens to what the app's server tells the page; returns the stop. */
type Listen = (on: (event: unknown) => void) => () => void;

export function usePaperboatList(
  /** The rows as the app's server gives them; it may fail. A guest's page asks the share, which gives a guest's rows. */
  read: () => Promise<unknown>,
  listen: Listen,
  /** The search is open. */
  searching: boolean,
  /** paperboatd's event in one of them, for a server that sends them in a way of its own. */
  pick: (event: unknown) => EngineEvent | undefined = engineEventOf,
): ListRow[] {
  const [rows, setRows] = useState<ListRow[]>([]);
  const reading = useRef(read);
  reading.current = read;
  const picking = useRef(pick);
  picking.current = pick;
  const asked = useRef(0);
  const answered = useRef(false);
  const ask = useCallback(() => {
    const n = ++asked.current;
    const got = (said: unknown) => {
      if (n !== asked.current || !Array.isArray(said)) return; // the last one asked: an answer can overtake another
      answered.current = true;
      setRows(listRowsOf(said));
    };
    reading.current().then(got, () => {});
  }, []);
  useEffect(() => ask(), [ask]);
  useEffect(() => listen((e) => picking.current(e)?.event === "list.changed" && ask()), [listen, ask]);
  useEffect(() => {
    if (searching && !answered.current && asked.current) ask();
  }, [searching, ask]);
  return rows;
}
