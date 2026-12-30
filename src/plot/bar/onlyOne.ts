// One popover of the plots at a time on the page. A pointer's press outside closes one already; a key's doesn't, so
// Enter on another plot's More would leave two.
let now: { owner: object; shut: () => void } | null = null;

/** `owner` opens a popover, closed by `shut`: another owner's is closed first. */
export function onlyOne(owner: object, shut: () => void) {
  if (now && now.owner !== owner) now.shut();
  now = { owner, shut };
}
