// Keys and presses the window holds back, in two cases:
// - `holdWindow`: a window that can't carry on (ServerGone, QA K1): no command runs, by key, menu, search or press,
//   except the dialog's own keys. Shortcuts the app wrote itself are stopped too: the window's keys are caught before
//   anything of the page hears them, the kit's listeners on the window coming first (added as the kit loads).
// - `holdKeys`: a moment the keys have nowhere right to go yet (Malachite's New note, QA N1: the name asked, the note on
//   its way, the old note's editor taking the focus back meanwhile). What is typed is kept, and given to whatever has
//   the focus once the app says it's ready (the new note), never to what had it before.
import { commandKey } from "../commands/keys.ts";
import { composing } from "../controls/composing.ts";

type Hold = { key(e: Event): void; press(e: Event): void };
/** The window's holds (`holdWindow`), the first in charge. */
const holds: Hold[] = [];

/** True while the window takes no command (`holdWindow`): useShortcuts, the menus and the search run none. */
export const commandsHeld = (): boolean => holds.length > 0;

const MODIFIERS = new Set(["Control", "Meta", "Shift", "Alt", "AltGraph", "CapsLock"]);
/** The keys a dialog's own keys answer to: moving between them, pressing one, Esc. */
const DIALOG_KEYS = new Set([
  "Tab",
  "Enter",
  " ",
  "Escape",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
]);
const KEY_EVENTS = ["keydown", "keyup", "keypress"] as const;
const PRESS_EVENTS = [
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
  "click",
  "dblclick",
  "auxclick",
  "contextmenu",
  "dragstart",
  "drop",
  "paste",
  "cut",
  "beforeinput",
] as const;

const stop = (e: Event) => {
  e.preventDefault();
  e.stopImmediatePropagation();
};
const isReload = (e: KeyboardEvent) => e.key === "F5" || (commandKey(e) && !e.altKey && e.key.toLowerCase() === "r");

/** The kit's own listeners on the window, in the capture phase, added once as the kit is first loaded: so they come
 *  before any the page adds later, even in the capture phase on the window too (useFocusMode's Ctrl Shift F, an app's
 *  own; paperboat-ui#261), which a hold's listeners added as it starts would come after. */
let guarded = false;
function guard() {
  if (guarded || typeof window === "undefined") return;
  guarded = true;
  for (const t of KEY_EVENTS) window.addEventListener(t, (e) => holds[0]?.key(e), true);
  for (const t of PRESS_EVENTS) window.addEventListener(t, (e) => holds[0]?.press(e), true);
}
guard();

/**
 * The window takes nothing but `within`'s own keys (a dialog's Reload and Close window), the window keys and a toast's ×
 * until the returned function is called: every key and press elsewhere is stopped before the page hears it (the app's
 * shortcuts, Ctrl K, the Menu key's Alt, a toast's Undo, typing into an editor behind), and so is any chord. F5 and
 * Ctrl R run `reload`. Heard by the kit's capture listeners on the window, added as it loaded, so before any of the page's own.
 */
export function holdWindow(
  within: () => Element | null | undefined,
  { reload }: { reload?: () => void } = {},
): () => void {
  guard();
  // `within`, or the window's own keys floating over its scrim (WindowKeys): the window can still be made small or
  // large, or closed (paperboat#698). And a toast's ×, so that none stays over it for good
  const inside = (t: EventTarget | null): Element | null | undefined => {
    if (!(t instanceof Node)) return null;
    const own = within();
    return own?.contains(t) ? own : (t as Element).closest?.(".window-keys, .toasts .remove");
  };
  const onKey = (e: Event) => {
    const k = e as KeyboardEvent;
    if (isReload(k)) {
      stop(e);
      if (e.type === "keydown" && !k.repeat) reload?.();
      return;
    }
    const at = inside(e.target);
    if (
      at &&
      (MODIFIERS.has(k.key) ? k.key === "Shift" : !k.ctrlKey && !k.metaKey && !k.altKey && DIALOG_KEYS.has(k.key))
    ) {
      // theirs: it does what it does there (Tab moves, Enter presses), and goes no further up to the page
      at.addEventListener(e.type, (up) => up.stopPropagation(), { once: true });
      return;
    }
    stop(e);
  };
  const onPress = (e: Event) => {
    if (!inside(e.target)) stop(e);
  };
  const hold: Hold = { key: onKey, press: onPress };
  holds.push(hold);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holds.splice(holds.indexOf(hold), 1);
  };
}

type HeldKey = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** What `holdKeys` returns: the release. `taken`: a dialog that opened took the focus, and the hold ended with it. */
export type HeldKeys = { (replay?: boolean): void; readonly taken: boolean };

const DIALOG = "[role=dialog]";

/**
 * Keys typed from now on are held, not heard by the page, until the returned `release` is called: with `replay` (the
 * default) they go, in order, to what has the focus then (a character is typed into it, another key is pressed on it),
 * without, they are dropped (what they were for didn't come). After `ms` they are dropped and the hold ends by itself,
 * so a hold the app forgets doesn't take the keyboard. Call it in the key's own handler (Enter on a name): that key
 * isn't held.
 *
 * A dialog that opens and takes the focus meanwhile ends the hold too, dropping what it held: what is typed from then on
 * is the dialog's (malachite#958). `taken` says so afterwards: what the app was about to show takes no focus then.
 *
 * An input method can't be stopped, nor held key by key: it writes where the focus is. So the focus waits in a field of
 * the hold's own, and what is written there is held in its turn. An app that gives something the focus releases in the
 * same task, as what gets it earlier has it again only at the release.
 */
export function holdKeys({ ms = 3000 }: { ms?: number } = {}): HeldKeys {
  const held: (HeldKey | string)[] = [];
  const own = document.createElement("textarea");
  own.tabIndex = -1;
  // in sight, as an input method shows its words beside it; on a phone, large enough not to be zoomed to
  own.style.cssText =
    "position:fixed;top:40%;left:50%;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px";
  let done = false,
    back: (() => void) | undefined;
  // the dialogs there as the hold starts, the one a name was asked in above all: it has not opened meanwhile
  const there = new Set(document.querySelectorAll(DIALOG));
  const takeFocus = () => {
    const at = document.activeElement;
    if (done || at === own || at?.closest(DIALOG)) return; // a dialog closing gives it back first
    back = focusOf(at);
    document.body.append(own);
    own.focus({ preventScroll: true });
  };
  const later = (e?: Event) => {
    if (e?.target === own) return;
    const dialog = (e?.target as Element | undefined)?.closest?.(DIALOG);
    if (dialog && !there.has(dialog)) {
      release.taken = true;
      release(false);
    } else setTimeout(takeFocus);
  };
  /** What an input method, or a list of emoji, has written until now. */
  const written = () => {
    if (own.value) held.push(own.value);
    own.value = "";
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (MODIFIERS.has(e.key)) return;
    if (composing(e)) {
      takeFocus();
      return e.stopImmediatePropagation();
    }
    stop(e);
    written();
    held.push({
      key: e.key,
      code: e.code,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
    });
  };
  // nothing typed reaches another field meanwhile (a key the browser types itself, words without a key)
  const onInput = (e: Event) => {
    if (e.target === own) return e.stopImmediatePropagation();
    stop(e);
    const { data } = e as InputEvent;
    if (data) held.push(data);
  };
  // words composed with no key before them (dictation) go into the hold's field from their first letter on: they come
  // before the timer has moved the focus there
  const onCompose = (e: Event) => {
    if (e.target !== own) takeFocus();
  };
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("compositionstart", onCompose, true);
  window.addEventListener("keypress", onInput, true);
  window.addEventListener("beforeinput", onInput, true);
  window.addEventListener("focusin", later, true);
  later();
  const release = ((replay = true) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("compositionstart", onCompose, true);
    window.removeEventListener("keypress", onInput, true);
    window.removeEventListener("beforeinput", onInput, true);
    window.removeEventListener("focusin", later, true);
    if (document.activeElement === own) back?.();
    written();
    own.remove();
    if (replay) for (const k of held) typeof k === "string" ? give(k) : press(k);
  }) as ((replay?: boolean) => void) & { taken: boolean };
  release.taken = false;
  const timer = setTimeout(() => release(false), ms);
  return release;
}

/** Gives `el` the focus it has now again, the caret where it is. */
function focusOf(el: Element | null) {
  const selection = document.getSelection(),
    range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  return () => {
    if (!(el instanceof HTMLElement) || !el.isConnected) return;
    el.focus({ preventScroll: true });
    if (!range || !el.isContentEditable) return;
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
}

/** Held words, typed into what has the focus now. */
function give(text: string) {
  const el = document.activeElement as HTMLElement | null;
  if (el && el !== document.body) typeInto(el, text);
}

/** A held key, given to what has the focus now: a character typed into it, any other key pressed on it (an editor's
 *  own handlers take Enter or Backspace; what none took, the field does as the browser would). */
function press(k: HeldKey) {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return;
  const text = k.key.length === 1 && !k.ctrlKey && !k.metaKey && !k.altKey;
  if (text) return typeInto(el, k.key);
  const ev = new KeyboardEvent("keydown", { ...k, bubbles: true, cancelable: true });
  if (!el.dispatchEvent(ev)) return;
  if (k.ctrlKey || k.metaKey || k.altKey) return;
  if (k.key === "Enter") typeInto(el, "\n");
  else if (k.key === "Backspace" || k.key === "Delete") erase(el, k.key === "Delete");
}

const field = (el: Element): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

function typeInto(el: HTMLElement, text: string) {
  if (field(el)) {
    if (text === "\n" && el instanceof HTMLInputElement) return;
    el.setRangeText(text, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, "end");
    el.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        data: text,
        inputType: text === "\n" ? "insertLineBreak" : "insertText",
      }),
    );
  } else if (el.isContentEditable) {
    document.execCommand(text === "\n" ? "insertParagraph" : "insertText", false, text === "\n" ? undefined : text);
  }
}

function erase(el: HTMLElement, forward: boolean) {
  if (field(el)) {
    let a = el.selectionStart ?? el.value.length,
      b = el.selectionEnd ?? a;
    if (a === b) forward ? (b = Math.min(el.value.length, b + 1)) : (a = Math.max(0, a - 1));
    el.setRangeText("", a, b, "end");
    el.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: forward ? "deleteContentForward" : "deleteContentBackward" }),
    );
  } else if (el.isContentEditable) {
    document.execCommand(forward ? "forwardDelete" : "delete");
  }
}
