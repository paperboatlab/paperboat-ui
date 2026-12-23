// ResultsPlot's inputs the pbr service is still writing: each drawn as a live source of it (results/resultsFollow.ts),
// followed until its run ends.
import { useEffect, useRef, useState } from "react";
import { followResults } from "../../results/resultsFollow.ts";
import type { LiveResults } from "../../results/resultsLive.ts";
import { isRemote, type RemoteResults } from "../../results/resultsRemote.ts";
import type { ResultsInput } from "./traces.ts";

/** What to draw for each input: itself, or for a file being written the live source that follows it. */
export function useFollowed(
  inputs: readonly ResultsInput[],
  onError: (e: Error) => void,
): (input: ResultsInput) => ResultsInput {
  const [lives, setLives] = useState<ReadonlyMap<ResultsInput, LiveResults>>(new Map());
  const stops = useRef(new Map<ResultsInput, () => void>());
  useEffect(() => {
    for (const [r, stop] of stops.current)
      if (!inputs.includes(r)) {
        stop();
        stops.current.delete(r);
      }
    for (const r of inputs.filter((i): i is RemoteResults => isRemote(i) && i.running)) {
      if (stops.current.has(r)) continue;
      const stop = followResults(r, (live) => setLives((m) => new Map(m).set(r, live)), { onError });
      stops.current.set(r, stop);
    }
  });
  useEffect(
    () => () => {
      for (const stop of stops.current.values()) stop();
      stops.current.clear();
    },
    [],
  );
  return (input) => lives.get(input) ?? input;
}
