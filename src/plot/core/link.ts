// Linked x (Results format, "One interaction everywhere"): the plots of a window that share a `PlotLink` show the same
// time span; a pan or zoom in one moves the others, and Home in one brings them all home. A replay's playhead can set
// it as well. Plain state with listeners, no React: any plot (or a host) can hold one.
export type Range = [number, number];

/** A span several plots share. `x` null: each shows all of its data. */
export class PlotLink {
  #x: Range | null = null;
  #listeners = new Set<(x: Range | null, from: unknown) => void>();

  get x(): Range | null {
    return this.#x;
  }

  /** Sets the span (null: home) and tells every listener but `from`, the plot that moved it. */
  set(x: Range | null, from?: unknown): void {
    if (x === this.#x || (x && this.#x && x[0] === this.#x[0] && x[1] === this.#x[1])) return;
    this.#x = x ? [x[0], x[1]] : null;
    for (const l of this.#listeners) l(this.#x, from);
  }

  /** Listens to every change; the function returned stops it. */
  listen(fn: (x: Range | null, from: unknown) => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }
}
