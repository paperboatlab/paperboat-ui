// A person as the kit draws them: the letters on their disc and the colour they keep. No React, no DOM, so a server
// can tell two people apart as well as a page can.

/** How many person colours there are; past them the colours repeat. */
export const PERSON_COLORS = 5;

/** The most letters a disc shows: two people whose names start alike get two. */
export const INITIALS_MAX = 2;

/** The colour token of the `n`th person (1 for the first); past five it starts again. */
export function personColor(n: number): string {
  const slot = Number.isFinite(n) ? (((Math.trunc(n) - 1) % PERSON_COLORS) + PERSON_COLORS) % PERSON_COLORS : 0;
  return `var(--person-${slot + 1})`;
}

/** A name's characters from its first letter or digit on, each in capitals. */
const lettersOf = (name: string): string[] => {
  const all = Array.from(name.trim());
  const at = all.findIndex((c) => /[\p{L}\p{N}]/u.test(c));
  return (at < 0 ? all : all.slice(at)).map((c) => c.toUpperCase());
};

/**
 * The letters on a person's disc: the first of their name, in capitals. Two people whose names start with the same
 * letter get two letters, and never more than two. `others` are the names they are shown with; their own name among
 * them is not another person.
 */
export function personInitials(name: string, others: readonly string[] = []): string {
  const mine = lettersOf(name);
  if (!mine.length) return "?";
  const own = name.trim().toLowerCase();
  const rivals = others
    .filter((o) => o.trim().toLowerCase() !== own)
    .map(lettersOf)
    .filter((r) => r.length > 0);
  const same = (n: number) => rivals.some((r) => r.length >= n && r.slice(0, n).join("") === mine.slice(0, n).join(""));
  let n = 1;
  while (n < INITIALS_MAX && n < mine.length && same(n)) n++;
  return mine.slice(0, n).join("");
}
