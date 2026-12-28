// What a link that invites to a hub on a server says (paperboat-ui#827): the page it opens in a browser and the
// Launcher's window. Plain JavaScript (types in inviteWords.d.ts), as the gateway's Node runs it too.

/** The words. join-server.js writes this function's own text into the page's script, so it uses nothing outside itself. */
export function inviteWords() {
  return {
    yourName: "Your name",
    join: "Join",
    tryAgain: "Try again",
    host: "You become the host of this hub.",
    /** Above Join where the address is plain http and not this computer's own: a hub for one network alone. */
    unencrypted: "Not encrypted: others on this network can read what you send.",
    /** A link that lets nobody in: what it is, then what to do. `by`: who invited, where the server says. */
    over(state, by, forHost) {
      const who = by || "whoever sent it";
      if (state === "used")
        return [
          "This link has been used. It worked once.",
          forHost ? "For a new one, run paperboat share on the server." : `Ask ${who} for a new one.`,
        ];
      if (state === "full") return ["This hub is full.", `Ask ${who} to make room, then open the link again.`];
      return ["This link no longer works.", "Ask whoever sent it for a new one."];
    },
    /** Why something that was asked for didn't come through. */
    errors: {
      name: "That name can't be used. Try another.",
      wait: "Too many tries. Wait a moment, then try again.",
      away: "This hub isn't reachable right now. Try again in a moment.",
      unreached: "Can't reach the hub. Check your connection, then try again.",
      unwritten: "This hub can't keep your sign-in right now. Tell the person who shares it.",
      failed: "Couldn't join. Try again.",
    },
  };
}
