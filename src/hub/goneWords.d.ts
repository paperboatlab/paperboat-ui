// The types of goneWords.js.

/** The two sentences for somebody `by` took out. */
export declare function hubGoneWords(by: string): [string, string];

/** Who took this person out of the shared hub, when that is why it refuses them. `body`: the answer's JSON, if any. */
export declare function goneBy(status: number, body: unknown): string | undefined;
