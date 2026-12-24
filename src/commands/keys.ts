// Keys as the user reads them: a chord or a key written the registry's way ("Ctrl Shift O", shortcuts.toml) shown as
// this machine has it, Ctrl as ⌘ and Alt as Option on a Mac. Pure, no React: the settings schema and the docs export
// read it in Node, where the keys stay the registry's.

/** A key combination. `ctrl` also means ⌘ on a Mac. `key` is `KeyboardEvent.key`, lower-case.
 *  `then`: a second stroke, as VS Code's Ctrl K Ctrl O (the first waits for it; see `keyAction`). */
export type Chord = { key: string; ctrl?: boolean; alt?: boolean; shift?: boolean; then?: Chord };

/** Whether the page runs on a Mac (a Paperboat window says so; a browser tab, its platform). False outside a page (Node:
 *  the docs export and the tests write the keys the registry's way; Node's own `navigator` says its host's). */
export function onMac(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as { paperboatWindow?: { platform?: string }; navigator?: Navigator };
  if (w.paperboatWindow?.platform) return w.paperboatWindow.platform === "darwin";
  const n = w.navigator as (Navigator & { userAgentData?: { platform?: string } }) | undefined;
  return /mac|iphone|ipad/i.test(n?.userAgentData?.platform || n?.platform || "");
}

/** Whether a key event holds the command key: Ctrl, or ⌘ on a Mac (paperboat-ui#243). On a Mac Control is the
 *  text fields' own (Control A, E, K, D, F, B…), so it never runs a command there, and ⌘ with Control isn't one either. */
export const commandKey = (e: { ctrlKey?: boolean; metaKey?: boolean }, mac = onMac()): boolean =>
  mac ? !!e.metaKey && !e.ctrlKey : !!(e.ctrlKey || e.metaKey);

/** The keys whose Ctrl stays Control on a Mac: there ⌘ ` is the system's (the app's next window: it never reaches the
 *  page), so Control ` opens the Console, as VS Code has it. The one list `chordMatches`, `describe` and
 *  `ariaShortcut` read, so the key, its label and what a screen reader says agree. */
export const MAC_CONTROL_KEYS: ReadonlySet<string> = new Set(["`"]);
const macControl = (key: string) => MAC_CONTROL_KEYS.has(key.toLowerCase());

/** Whether `e` holds what a chord's `ctrl` asks for, with `key`: the command key (`commandKey`), or on a Mac Control
 *  alone for a key in MAC_CONTROL_KEYS. */
export const ctrlHeld = (key: string, e: { ctrlKey?: boolean; metaKey?: boolean }, mac = onMac()): boolean =>
  mac && macControl(key) ? !!e.ctrlKey && !e.metaKey : commandKey(e, mac);

const MODIFIERS = new Set(["Ctrl", "Alt", "Shift"]);
/** Each word of `keys` with the key of its stroke: the first word after it that isn't a modifier. */
const withStrokeKey = (keys: string) => {
  const words = keys.split(" ");
  return words.map((w, i) => ({ w, key: words.slice(i).find((x) => !MODIFIERS.has(x)) ?? "" }));
};

/** The same key on a Mac: Ctrl is ⌘ (Control for a key in MAC_CONTROL_KEYS), Alt is Option ("Ctrl Shift Z" →
 *  "⌘ Shift Z", "Ctrl `" → "Control `"). */
export const macKeys = (keys: string): string =>
  withStrokeKey(keys)
    .map(({ w, key }) => (w === "Ctrl" ? (macControl(key) ? "Control" : "⌘") : w === "Alt" ? "Option" : w))
    .join(" ");

/**
 * A key as this machine shows it, words joined by spaces (shortcuts.toml): "Ctrl Shift K", "Ctrl K Ctrl O"; on a Mac
 * "⌘ Shift K", "Option A". Takes a chord, or keys written the registry's way ("Ctrl Shift O"), so every label in the
 * kit, and every `shortcut` an app gives, is shown through here.
 */
export function describe(c: Chord | string, mac = onMac()): string {
  if (typeof c === "string") return mac ? macKeys(c) : c;
  const key = c.key.charAt(0).toUpperCase() + c.key.slice(1); // "K", "F1", "Enter"
  const one = [c.ctrl && "Ctrl", c.alt && "Alt", c.shift && "Shift", key].filter(Boolean).join(" ");
  return describe(c.then ? `${one} ${describe(c.then, false)}` : one, mac);
}

/** A sentence with its keys as this machine shows them: "Press Ctrl S" is "Press ⌘ S" on a Mac. Words that went through
 *  here before stay as they are. */
export const keyWords = (text: string, mac = onMac()): string => text.replace(/\bCtrl\b/g, () => describe("Ctrl", mac));

/** `aria-keyshortcuts` for one stroke, a chord or written the registry's way: "Ctrl Shift K" → "Control+Shift+K"
 *  ("Meta+Shift+K" on a Mac, where a key in MAC_CONTROL_KEYS keeps Control). */
export function ariaShortcut(c: Chord | string, mac = onMac()): string {
  return withStrokeKey(typeof c === "string" ? c : describe(c, false))
    .map(({ w, key }) => (w === "Ctrl" ? (mac && !macControl(key) ? "Meta" : "Control") : w))
    .join("+");
}
