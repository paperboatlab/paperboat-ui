// Whether the content a component is in shows: a panel with several contents (Panel `contents`) keeps them all
// mounted and shows one, and says so here to what is inside each; so does the Board to the view it covers
// (BoardSwitch). The kit's window keys and the views that draw over and
// over (live plots, the 3D view, the note graph) stand still while theirs is off; an app's own do by asking.
import { createContext, createElement, useContext, type ReactNode } from "react";

const Shown = createContext(true);

/** False inside a panel's content that another has taken the place of, and in a view under the Board; true anywhere
 *  else. */
export const usePanelShown = () => useContext(Shown);

/** Says `shown` to what is inside; off in an outer content, off here too. */
export function PanelShown({ shown, children }: { shown: boolean; children: ReactNode }) {
  return createElement(Shown.Provider, { value: useContext(Shown) && shown }, children);
}
