// The places others publish in a live text (peers.ts; Julix's client/peers.ts): sent in the host's accepted coordinates
// and read back through this window's unsent edits. No DOM.
import type { ChangeDesc } from "@codemirror/state";
import { mapPresence, textPresence, type TextPresence, type TextPresenceEvent } from "@paperboatlab/collab/presence";
import type { DocumentSession } from "@paperboatlab/collab/session";

/** The live text the layer is over: collab's session, with its unsent edits and the length the host has accepted. */
export type PeerSession = Pick<
  DocumentSession<unknown, unknown>,
  "path" | "presenceBase" | "presenceSubmission" | "subscribe"
> & {
  readonly pendingChanges: readonly ChangeDesc[];
  readonly confirmedLength: number;
};

/** One other window in this file, for the app's People. */
export type Person = Pick<TextPresenceEvent, "name" | "color" | "by">;

/** `value`'s places after `changes`. */
export const through = (value: TextPresence, changes: ChangeDesc) =>
  mapPresence(value, (pos, bias) => changes.mapPos(pos, bias));

/** What this window publishes: anchors in accepted coordinates, and as they are after the prefix in flight, so the
 *  relay can check them against an exact receipt when an ACK is on its way. Nothing while the session can't be seen. */
export function outgoing(session: PeerSession, value: TextPresence) {
  const base = session.presenceBase;
  if (!base) return;
  const sent = session.presenceSubmission,
    changes = session.pendingChanges;
  const project = (count: number) => changes.slice(count).reduceRight((p, c) => through(p, c.invertedDesc), value);
  return { ...base, ...project(0), ...(sent && { submitted: { ...sent, value: project(sent.count) } }) };
}

/** Another window's places in this one's text, or nothing when they are of another file or another version. */
export function incoming(session: PeerSession, event: TextPresenceEvent) {
  const base = session.presenceBase;
  if (
    !base ||
    base.path !== event.path ||
    base.session !== event.session ||
    base.epoch !== event.epoch ||
    base.version !== event.version
  )
    return;
  const value = textPresence(event.value, session.confirmedLength);
  return value && session.pendingChanges.reduce(through, value);
}
