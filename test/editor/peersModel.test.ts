// What the peer layer publishes and reads back while this window has unsent edits (peersModel.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ChangeSet } from "@codemirror/state";
import type { TextPresenceEvent } from "@paperboatlab/collab/presence";
import { incoming, outgoing, type PeerSession } from "../../src/editor/peersModel.ts";

const base = { path: "a.jl", session: "s", epoch: 1, version: 4 };
// the host has "0123456789"; this window has typed "ab" at 0, then "c" at its end, both unsent
const first = ChangeSet.of({ from: 0, insert: "ab" }, 10),
  second = ChangeSet.of({ from: 12, insert: "c" }, 12);
const session = (over: Partial<PeerSession> = {}): PeerSession => ({
  path: base.path,
  presenceBase: base,
  presenceSubmission: undefined,
  pendingChanges: [first.desc, second.desc],
  confirmedLength: 10,
  subscribe: () => () => {},
  ...over,
});
const here = { pointer: { pos: 13 }, selection: { anchor: 2, head: 7 } };

test("places go out as the host has them, and also as they are after the prefix in flight", () => {
  assert.deepEqual(outgoing(session(), here), { ...base, pointer: { pos: 10 }, selection: { anchor: 0, head: 5 } });
  const sent = { batch: "b9", count: 1 };
  assert.deepEqual(outgoing(session({ presenceSubmission: sent }), here), {
    ...base,
    pointer: { pos: 10 },
    selection: { anchor: 0, head: 5 },
    submitted: { ...sent, value: { pointer: { pos: 12 }, selection: { anchor: 2, head: 7 } } },
  });
  assert.equal(outgoing(session({ presenceBase: undefined }), here), undefined);
});

test("another's places come in through the unsent edits, and only those of this file and version", () => {
  const event: TextPresenceEvent = {
    ...base,
    type: "live-presence",
    by: "w",
    name: "Mira",
    color: 1,
    value: { pointer: { pos: 10 }, selection: { anchor: 0, head: 5 } },
  };
  assert.deepEqual(incoming(session(), event), { pointer: { pos: 13 }, selection: { anchor: 2, head: 7 } });
  for (const other of [{ path: "b.jl" }, { session: "t" }, { epoch: 2 }, { version: 3 }])
    assert.equal(incoming(session(), { ...event, ...other }), undefined, JSON.stringify(other));
  // past the host's end: not a place in the accepted text
  assert.equal(incoming(session(), { ...event, value: { pointer: { pos: 11 }, selection: null } }), undefined);
  assert.equal(incoming(session({ presenceBase: undefined }), event), undefined);
});
