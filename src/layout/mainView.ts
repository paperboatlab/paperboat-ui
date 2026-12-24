// The app's main view, and what takes the focus in it: for a panel that hides or lies over it (Panel.tsx), and a window
// that closes after its opener has gone (dialogs/focusBack.ts).

/** The main view, not looked for in `el` (the overlay over it): what the app marks `data-main` (where it isn't its main
 *  panel: Simplicial's Board in Lookout, its drawers beside it in the bay), else the app's main panel (`data-focus`),
 *  else the bay. */
export const mainViewOf = (el?: Element) => {
  const shown = (e: Element) => !el?.contains(e) && (e as HTMLElement).offsetParent !== null;
  for (const sel of ["[data-main]", "[data-focus]", ".bay"]) {
    const e = [...document.querySelectorAll(sel)].find(shown);
    if (e) return e;
  }
  return null;
};

/** What takes the focus in the main view when what had it goes: the note's own editing surface, else the view itself (made
 *  focusable, not in the tab order). Never one of its keys: the first is often a tab's ×, which an Enter would press. */
export function focusTarget(main: Element): HTMLElement {
  const shown = (e: Element) => (e as HTMLElement).offsetParent !== null && !e.closest("[inert]");
  const found = [
    ...main.querySelectorAll<HTMLElement>('[contenteditable=""], [contenteditable="true"], textarea'),
  ].find(shown);
  if (found) return found;
  const view = main as HTMLElement;
  if (!view.hasAttribute("tabindex")) {
    view.setAttribute("tabindex", "-1");
    view.dataset.pbHeld = ""; // no ring round the whole view (ui.css)
  }
  return view;
}
