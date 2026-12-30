// A plot's numbers as it runs, written straight into the boxes that show them (PlotHead's signals, and PlotNow's line
// on the screen): a sample redraws a number's text, never the row, its folding or the page's layout. In the mono face
// every figure is as wide as the next, so a box is as many `ch` wide as its signal's longest number yet, and widens
// only when a longer one comes. A number is never lost: where neither the keys nor the screen has room for it, its
// key's tooltip says it.

export type PlotValues = {
  /** A box for signal `id`'s number: filled now and at each `set`, until the returned call. */
  add(id: string, box: HTMLElement): () => void;
  /** The numbers now, by signal. */
  set(values: ReadonlyMap<string, string>): void;
  /** Hears a box widen (what fits on the row is measured again); returns what stops it. */
  onWiden(heard: () => void): () => void;
  /** Whether the numbers can be seen: in the keys (the row says), or on the screen's line (PlotNow says). */
  seen(where: "keys" | "screen", can: boolean): void;
  /** Hears signal `id`'s number while it can be seen in neither, "" while it can; returns what stops it. */
  unseen(id: string, hear: (text: string) => void): () => void;
};

export function plotValues(): PlotValues {
  const boxes = new Map<string, Set<HTMLElement>>();
  const longest = new Map<string, number>();
  const heard = new Set<() => void>();
  const tips = new Map<string, Set<(text: string) => void>>();
  const can = { keys: true, screen: false };
  let now: ReadonlyMap<string, string> = new Map();
  const unsaid = (id: string) => (can.keys || can.screen ? "" : (now.get(id) ?? ""));
  const tell = () => {
    for (const [id, of] of tips) for (const hear of of) hear(unsaid(id));
  };
  const write = (box: HTMLElement, id: string) => {
    const text = now.get(id) ?? "",
      width = `${longest.get(id) ?? 0}ch`;
    // the same text node with new text: a new node at each sample would have the page's styles worked out again
    const node = box.firstChild;
    if (!node) box.textContent = text;
    else if (node.nodeValue !== text) node.nodeValue = text;
    if (box.style.width !== width) box.style.width = width;
  };
  return {
    add(id, box) {
      const of = boxes.get(id) ?? new Set();
      boxes.set(id, of.add(box));
      write(box, id);
      return () => {
        of.delete(box);
      };
    },
    set(values) {
      now = values;
      let widened = false;
      for (const [id, text] of values)
        if (text.length > (longest.get(id) ?? 0)) {
          longest.set(id, text.length);
          widened = true;
        }
      for (const [id, of] of boxes) for (const box of of) write(box, id);
      if (!can.keys && !can.screen) tell();
      if (widened) for (const hear of heard) hear();
    },
    onWiden(hear) {
      heard.add(hear);
      return () => {
        heard.delete(hear);
      };
    },
    seen(where, is) {
      if (can[where] === is) return;
      can[where] = is;
      tell();
    },
    unseen(id, hear) {
      const of = tips.get(id) ?? new Set();
      tips.set(id, of.add(hear));
      hear(unsaid(id));
      return () => {
        of.delete(hear);
      };
    },
  };
}
