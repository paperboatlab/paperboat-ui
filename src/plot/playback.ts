// Playing a finished run back: the clock, and what the playhead does at the run's end. An app keeps the playhead with the
// rest of its state, and the speed and the loop as it likes.
import { useEffect, useRef } from "react";

/** Where a playback is, in the run's own time, and whether it runs. */
export type Playhead = { time: number; playing: boolean };

/** A run's first and last time. */
type Span = { from: number; to: number };

/** Play and Pause: at the end, Play begins the run again. */
export function startOrStop(head: Playhead, { from, to }: Span, playing: boolean): Playhead {
  return { time: playing && head.time >= to ? from : head.time, playing };
}

/** A playing playhead `seconds` of the run's time on: at the end it goes round (`loop`), by as much as it went past, or
 *  stops there. */
export function playOn(head: Playhead, { from, to, loop }: Span & { loop: boolean }, seconds: number): Playhead {
  if (!head.playing) return head;
  const next = head.time + seconds;
  if (next < to) return { time: Math.max(from, next), playing: true };
  if (loop) return { time: to > from ? from + ((next - from) % (to - from)) : from, playing: true };
  return { time: to, playing: false };
}

/** While `playing`, calls `step` once a frame with the seconds since the frame before, a quarter of one at most: the time
 *  a tab was away isn't played at once. */
export function usePlayClock(playing: boolean, step: (seconds: number) => void): void {
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      latest.current(Math.min(Math.max(now - last, 0) / 1000, 0.25));
      last = now;
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);
}
