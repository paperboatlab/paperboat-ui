// A results file (`.pbr`) shown as a file: what it was made of and when, how the run ended, whether that source changed
// since, over the kit's plot, which says in its own bar when the file was edited. The preview window shows it
// (FilePreview.tsx); an app with its own place for a results file puts it there (`ResultsFile`), or takes its parts
// (`useResultsFile`, `ResultsAbout`, `ResultsDrawn`). The pbr service reads the file and sends what the plot can show,
// so a file of any size is drawn.
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { Key } from "../controls/Key.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import type { PbrClient } from "../pbr/client.ts";
import type { TomlTable } from "../pbr/manifest.ts";
import { ResultsPlot } from "../plot/ResultsPlot.tsx";
import {
  endState,
  madeBy,
  resultsFacts,
  type ResultsFacts,
  type ResultsState,
  sourceState,
} from "../results/resultsFacts.ts";
import { openResults, type RemoteResults } from "../results/resultsRemote.ts";
import { shortWhen } from "../values/when.ts";

export type ResultsReading = {
  /** How the file is read: the app's way to the pbr service (`pbrClient`). */
  client: PbrClient;
  /** The file's time in the app's list: the file is read again when it changes. */
  version?: number;
  /** Any file's time in that list, for the file's source: when it changes, only the file's state is asked again. */
  changed?: (path: string) => number | undefined;
  /** Calls `again` once the app's server is back, after the file could not be read. Returns how to stop. */
  onBack?: (again: () => void) => () => void;
};

type Got = { path: string; results?: RemoteResults; error?: Error };

/** The file as the service gives it, and what it says of itself. */
export function useResultsFile(path: string, { client, version, changed, onBack }: ResultsReading) {
  const [got, setGot] = useState<Got | null>(null);
  const [, stateRead] = useReducer((n: number) => n + 1, 0);
  const [tries, again] = useReducer((n: number) => n + 1, 0);
  const service = useRef(client);
  service.current = client;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a changed version, or another try, reads the file again
  useEffect(() => {
    let live = true;
    openResults(path, { client: service.current }).then(
      (results) => live && setGot({ path, results }),
      (error: Error) => live && setGot({ path, error }),
    );
    return () => {
      live = false;
    };
  }, [path, version, tries]);
  const failed = !!got?.error;
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked once for each failure
  useEffect(() => (failed ? onBack?.(again) : undefined), [failed]);
  const here = got?.path === path ? got : null,
    results = here?.results;
  const facts = useMemo(() => results && resultsFacts(results.manifest), [results]);
  const time = facts?.source === undefined ? undefined : changed?.(facts.source);
  const asked = useRef<{ results?: RemoteResults; time?: number }>({});
  useEffect(() => {
    const before = asked.current;
    asked.current = { results, time };
    if (!results || before.results !== results || before.time === time) return;
    results.refresh().then(stateRead, () => {});
  }, [results, time]);
  return { results, facts, error: here?.error };
}

const pill = (s: ResultsState | null) =>
  s && (
    <span className={`pb-results-state ${s.kind}`} title={s.title}>
      {s.words}
    </span>
  );

/** Today's time, else the date with it, and the year of another one. */
const when = (at: Date) =>
  shortWhen(at, { time: true, date: at.getFullYear() === new Date().getFullYear() ? "day-month" : "year" });

/** What stands beside the file's name: its source, who made it and when, and its states. */
export function ResultsAbout({
  results,
  facts,
  apps,
}: {
  results: RemoteResults;
  facts: ResultsFacts;
  /** The installed apps, for the maker's name as its manifest writes it. */
  apps: readonly { name: string; label: string }[];
}) {
  const by = madeBy(facts, apps.find((a) => a.name === facts.app)?.label);
  return (
    <>
      <span className="pb-results-facts">
        {[facts.source, by].filter(Boolean).join(" · ")}
        {facts.at && (
          <>
            {facts.source || by ? " · " : ""}
            <time dateTime={facts.at.toISOString()} title={facts.at.toLocaleString()}>
              {when(facts.at)}
            </time>
          </>
        )}
      </span>
      {/* a file edited since says so itself, in the plot's bar */}
      {results.running ? (
        <span className="pb-results-state busy">
          <Spinner size={12} /> running
        </span>
      ) : (
        pill(endState(facts, results.stopped))
      )}
      {pill(sourceState(results.stale(), facts.source))}
    </>
  );
}

const nudge = (text: ReactNode) => (
  <div className="pb-results-nudge" role="status">
    <Icon name="warning" />
    <span>{text}</span>
  </div>
);

/** The file's plot, or why there is none. `view`: the one it starts with; another view is another plot (`key`). */
export function ResultsDrawn({
  path,
  results,
  view,
  client,
}: {
  path: string;
  results: RemoteResults;
  view?: TomlTable;
  client: PbrClient;
}) {
  const files = useMemo(() => [results], [results]);
  if (results.opens !== "kind")
    return nudge(
      <>
        Can't draw <b>{path}</b>: a newer Paperboat made it, or it isn't a results file.
      </>,
    );
  return (
    <div className="pb-results-figure">
      <ResultsPlot results={files} view={view} wheel="ctrl" client={client} />
    </div>
  );
}

/** A results file as a whole: what it says of itself (with `openIn`'s key beside it), and its plot. While it is read
 *  it says so; a file that can't be read, why. The parts stand one under the other in the app's own box. */
export function ResultsFile({
  path,
  apps,
  openIn,
  ...reading
}: ResultsReading & {
  path: string;
  apps: readonly { name: string; label: string }[];
  /** The key to the app that made the file, where there is one and the box's head has none. */
  openIn?: { label: string; run: () => void };
}) {
  const { results, facts, error } = useResultsFile(path, reading);
  // the service starts a damaged one's message with its code (`not-container: x.pbr: not a zip: …`)
  if (error)
    return nudge(
      <>
        Can't show <b>{path}</b>:{" "}
        {/^(not-container|zip): /.test(error.message)
          ? "it isn't a results file, or it is damaged"
          : error.message.replace(/\.$/, "")}
        .
      </>,
    );
  if (!results || !facts) return <div className="pb-results-wait">Reading {path}…</div>;
  return (
    <>
      <div className="pb-results-head">
        <ResultsAbout results={results} facts={facts} apps={apps} />
        {openIn && (
          <Key size="sm" icon="link-external" onClick={openIn.run}>
            Open in {openIn.label}
          </Key>
        )}
      </div>
      <ResultsDrawn path={path} results={results} client={reading.client} />
    </>
  );
}
