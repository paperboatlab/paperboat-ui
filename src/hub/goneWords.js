// What somebody reads who the host took out of a hub (paperboat-ui#822), a sentence a line: in the People tab, in the
// Launcher and, from the gateway, on the page in a browser; and how a page learns who did it. Plain JavaScript (types in
// goneWords.d.ts), as the gateway's Node runs it too.

/** The two sentences for somebody `by` took out. */
export const hubGoneWords = (by) => [`${by} has taken you out of this hub.`, "To come back, ask for a new invitation."];

/** Who took this person out of the shared hub, when that is why it refuses them: the gateway answers their page 401
 *  with `{gone: {by}}`. */
export const goneBy = (status, body) => {
  const by = status === 401 ? body?.gone?.by : undefined;
  return typeof by === "string" ? by : undefined;
};
