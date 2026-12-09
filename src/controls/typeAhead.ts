// A native select's type-ahead, for the kit Select (Select.tsx).
/** The option a letter typed picks (type-ahead): what `typed` starts, the next one after `from` when one letter repeats. */
export function typeAhead(
  options: readonly { label: string; disabled?: boolean }[],
  typed: string,
  from: number,
): number {
  const repeat = typed.length > 1 && [...typed].every((c) => c === typed[0]);
  const text = repeat ? typed[0] : typed;
  const n = options.length;
  for (let k = 0; k < n; k++) {
    const i = (from + (text.length === 1 ? 1 : 0) + k) % n;
    if (!options[i].disabled && options[i].label.toLowerCase().startsWith(text)) return i;
  }
  return -1;
}
