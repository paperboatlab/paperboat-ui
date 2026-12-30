// A plot's numbers as it runs, written straight into the boxes that show them (PlotHead's signals): a sample redraws a
// number's text, never the row, its folding or the page's layout. In the mono face every figure is as wide as the
// next, so a box is as many `ch` wide as its signal's longest number yet, and widens only when a longer one comes.

export type PlotValues = {
  /** A box for signal `id`'s number: filled now and at each `set`, until the returned call. */
  add(id: string, box: HTMLElement): () => void;
  /** The numbers now, by signal. */
  set(values: ReadonlyMap<string, string>): void;
  /** Hears a box widen (what fits on the row is measured again); returns what stops it. */
  onWiden(heard: () => void): () => void;
};

export function plotValues(): PlotValues {
  const boxes = new Map<string, Set<HTMLElement>>();
  const longest = new Map<string, number>();
  const heard = new Set<() => void>();
  let now: ReadonlyMap<string, string> = new Map();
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
      if (widened) for (const hear of heard) hear();
    },
    onWiden(hear) {
      heard.add(hear);
      return () => {
        heard.delete(hear);
      };
    },
  };
}
