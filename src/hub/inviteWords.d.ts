// The types of inviteWords.js.

/** What a link that invites to a hub says, in the browser's page and in the Launcher's window. */
export declare function inviteWords(): {
  yourName: string;
  join: string;
  tryAgain: string;
  host: string;
  /** Above Join where the address is plain http and not this computer's own. */
  unencrypted: string;
  /** A link that lets nobody in: what it is, then what to do. `by`: who invited, where the server says. */
  over: (state: "used" | "full" | "off", by?: string, forHost?: boolean) => [string, string];
  /** Why something that was asked for didn't come through. */
  errors: Record<"name" | "wait" | "away" | "unreached" | "unwritten" | "failed", string>;
};
