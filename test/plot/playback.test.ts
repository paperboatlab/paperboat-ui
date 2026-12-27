// A run played back (plot/playback.ts): the playhead in the run's own time, what it does at the end, and Play there.
// Its clock in a browser: playbackBrowser.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { playOn, startOrStop } from "../../src/plot/playback.ts";

const run = { from: 5, to: 15 };
const on = (time: number) => ({ time, playing: true });

test("a playhead goes on in the run's own time; a stopped one stays", () => {
  assert.deepEqual(playOn(on(5), { ...run, loop: false }, 0.5), on(5.5));
  assert.deepEqual(playOn({ time: 7, playing: false }, { ...run, loop: true }, 1), { time: 7, playing: false });
  assert.deepEqual(playOn(on(0), { ...run, loop: false }, 0.1), on(5), "left from a run that began earlier");
});

test("at the end it stops, or goes round by as much as it went past", () => {
  assert.deepEqual(playOn(on(14), { ...run, loop: false }, 3), { time: 15, playing: false });
  assert.deepEqual(playOn(on(14), { ...run, loop: true }, 3), on(7));
  assert.deepEqual(playOn(on(14), { ...run, loop: true }, 1), on(5), "the end itself is the start again");
  assert.deepEqual(playOn(on(14), { ...run, loop: true }, 24), on(8), "more than a whole run");
  assert.deepEqual(playOn(on(5), { from: 5, to: 5, loop: true }, 1), on(5), "a run of one sample");
});

test("Play at the end begins the run again; elsewhere it goes on, and Pause stays", () => {
  assert.deepEqual(startOrStop({ time: 15, playing: false }, run, true), on(5));
  assert.deepEqual(startOrStop({ time: 9, playing: false }, run, true), on(9));
  assert.deepEqual(startOrStop(on(15), run, false), { time: 15, playing: false });
});
