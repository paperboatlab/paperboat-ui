// A results file the service is writing, followed: a live source (resultsLive.ts) of its shape, fed the rows and
// events as the service tells of them and finished when the run ends, so that a plot follows it as it follows a run
// in the page.
import { LiveResults } from "./resultsLive.ts";
import type { ResultsCell } from "./resultsRead.ts";
import type { RemoteResults } from "./resultsRemote.ts";

/** How often the file is asked after while it is written, ms: what an event lost with the connection would have told. */
const EVERY = 5000;

/** Follows `remote` until its run ends. `onSource` is given the live source once it holds what the file does, and a new
 * one when the run declares another table or signal. Returns the way to stop. */
export function followResults(
  remote: RemoteResults,
  onSource: (live: LiveResults) => void,
  options: { every?: number; onError?: (e: Error) => void } = {},
): () => void {
  let live: LiveResults | undefined;
  let shape = "";
  let events = 0;
  let stopped = false;
  let queue = Promise.resolve();
  const have = new Map<string, number>();

  /** Gives the live source what the file holds and it doesn't yet, as `remote` last read it. */
  const take = async () => {
    const now = JSON.stringify(remote.tables.map((t) => [t.id, t.signals.map((s) => s.id)]));
    const fresh = !live || now !== shape;
    const source = fresh ? new LiveResults(remote.manifest) : live!;
    if (fresh) {
      have.clear();
      events = 0;
    }
    const running = remote.running;
    for (const table of remote.tables) {
      const n = have.get(table.id) ?? 0;
      const total = table.rows ?? 0;
      if (total <= n) continue;
      const rows: ResultsCell[][] = [];
      for await (const row of remote.rows(table.id, [n, total - 1])) rows.push(row);
      source.append(table.id, rows);
      have.set(table.id, n + rows.length);
    }
    const all = await remote.events();
    for (const e of all.slice(events)) source.event(e);
    events = all.length;
    if (stopped) return;
    if (!running) source.finish();
    if (fresh) {
      live = source;
      shape = now;
      onSource(source);
    }
    if (!running) stop();
  };

  const then = (work: () => Promise<void>) => {
    queue = queue.then(async () => {
      if (!stopped) await work();
    });
    queue = queue.catch((e: Error) => options.onError?.(e));
  };
  const close = remote.subscribe((e) => {
    if (e.event !== "removed" && e.event !== "renamed") return then(take);
    live?.finish();
    stop();
  });
  const timer = setInterval(
    () =>
      then(async () => {
        await remote.refresh();
        await take();
      }),
    options.every ?? EVERY,
  );
  const stop = () => {
    stopped = true;
    clearInterval(timer);
    close();
  };
  then(take);
  return stop;
}
