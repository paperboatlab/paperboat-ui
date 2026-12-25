// The change from light to dark (and back): one cross-fade of the whole window on --glide (300 ms, the one
// curve --ease), so nothing flips in pieces; canvases (plots, the editor) fade with the rest because the
// View Transitions API fades a snapshot. Only on a change the user made, never at the first paint; reduced
// motion makes it instant. Where View Transitions are missing, colours glide on --glide instead. A press
// while the fade runs belongs to what is under it (passPresses).
const GLIDE_MS = 300;

type Transition = { ready: Promise<unknown>; finished: Promise<unknown>; skipTransition: () => void };
type Doc = Document & { startViewTransition?: (update: () => void) => Transition };

export function applyTheme(shown: "light" | "dark", root: HTMLElement = document.documentElement): void {
  const before = root.dataset.theme;
  const set = () => {
    root.dataset.theme = shown;
  };
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!before || before === shown || reduce) {
    set();
    return;
  } // the first paint, no change, or no motion
  const doc = document as Doc;
  if (doc.startViewTransition) {
    const fade = doc.startViewTransition(set);
    // a transition the page cuts short (the scale changing with it) only skips the fade: not an error
    fade.ready.catch(() => {});
    passPresses(fade);
    return;
  }
  root.classList.add("pb-theme-changing");
  set();
  setTimeout(() => root.classList.remove("pb-theme-changing"), GLIDE_MS + 50);
}

/** Firefox hits what is under a view transition (themeTransition.css). Chromium hits nothing there: a press lands on
 *  the root. The fade then ends at once, and the press is made again on what is under the pointer once it is let go.
 *  A drag, or a right press, in that moment has only ended the fade. */
function passPresses(fade: Transition) {
  const root = document.documentElement;
  const down = (press: PointerEvent) => {
    if (press.target !== root) return; // it reached what is under it
    fade.skipTransition();
    if (press.button !== 0 || !press.isPrimary) return;
    // nothing else hears this one: a press on the root reads as outside every menu and dialog
    press.preventDefault();
    press.stopImmediatePropagation();
    const held = new AbortController();
    const on = (type: string, heard: (e: PointerEvent) => void) =>
      addEventListener(type, heard as EventListener, { capture: true, signal: held.signal });
    on("pointercancel", () => held.abort());
    on("pointerdown", () => held.abort()); // its release was never heard
    on("click", (e) => e.target === root && e.stopImmediatePropagation());
    on("pointerup", (release) => {
      if (release.pointerId !== press.pointerId) return; // another finger's
      release.stopImmediatePropagation();
      // after the browser's own click, which is the root's, and once the page is back
      setTimeout(() => {
        held.abort();
        void fade.finished.then(() => pressUnder(press, release));
      });
    });
  };
  addEventListener("pointerdown", down, true);
  void fade.finished.finally(() => removeEventListener("pointerdown", down, true));
}

/** A press and its release made on what is under them, as the browser would have. A mouse's is whole again; a finger
 *  or a pen is gone by then and can't be captured, so it makes the click alone. */
function pressUnder(press: PointerEvent, release: PointerEvent) {
  const { clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey } = release;
  const under = document.elementFromPoint(clientX, clientY);
  if (!under || Math.hypot(clientX - press.clientX, clientY - press.clientY) > 4) return; // a drag
  const keys = { ctrlKey, shiftKey, altKey, metaKey };
  const at = { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, ...keys };
  const mouse = { ...at, clientX, clientY, screenX, screenY };
  const { pointerId, pointerType, isPrimary } = release;
  const pointer = { ...mouse, pointerId, pointerType, isPrimary };
  const whole = pointerType === "mouse";
  // a pointerdown refused holds the mouse's two events back, a mousedown refused the focus
  const compat = !whole || under.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
  if (compat && (!whole || under.dispatchEvent(new MouseEvent("mousedown", { ...mouse, buttons: 1 })))) {
    const takes = under.closest<HTMLElement>("a[href], button, input, select, textarea, [tabindex], [contenteditable]");
    if (takes) takes.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur?.();
  }
  if (whole) {
    under.dispatchEvent(new PointerEvent("pointerup", pointer));
    if (compat) under.dispatchEvent(new MouseEvent("mouseup", mouse));
  }
  under.dispatchEvent(new MouseEvent("click", mouse));
}
