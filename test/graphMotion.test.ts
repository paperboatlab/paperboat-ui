import assert from "node:assert/strict";
import { test } from "node:test";
import { type Motion, scenes } from "./fixtures/graphMotion.ts";

// The note graph's motion on generated hubs of 200, 1000 and 3000 notes in clustered topics (malachite#253),
// stepped once a frame as NoteGraph shows it: opening (the breath to rest), warmed again at rest, a topic note
// dragged and let go. Fails on jitter: notes that keep turning back, a stop while still moving, the graph far
// from a drag moving with it, or a drag that takes long to calm.
for (const size of [200, 1000, 3000])
  test(`a hub of ${size} notes settles and drags without jitter`, { timeout: 60_000 }, () => {
    const r = scenes(size);
    const say = (k: string, m: Motion) =>
      `${k}: ${m.frames} frames, ${(100 * m.reversals).toFixed(2)}% turn back, ${m.shaking} shaking, ` +
      `peak ${m.peak.toFixed(2)}, last ${m.last.toFixed(3)}, far ${m.watched.toFixed(2)}`;
    for (const k of ["open", "rest", "drag", "after"] as const) {
      const m = r[k];
      console.log(`# ${size} ${say(k, m)}`);
      assert.ok(m.shaking <= Math.floor(size / 500), `${say(k, m)}: notes keep turning back`);
      assert.ok(m.reversals < 0.005, `${say(k, m)}: moving notes turn back`);
    }
    for (const k of ["open", "rest", "after"] as const)
      assert.ok(r[k].last < 0.1, `${say(k, r[k])}: stops while still moving`);
    for (const k of ["drag", "after"] as const)
      assert.ok(r[k].watched < 0.05, `${say(k, r[k])}: notes three links from the drag move with it`);
    assert.ok(r.after.frames <= 240, `${say("after", r.after)}: a drag calms within 4 s of letting go`);
  });
