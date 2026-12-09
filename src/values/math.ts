// TeX as HTML (KaTeX), for a note's $…$ and $$…$$ and anything else that shows math. A note may come from
// anyone: `trust` stays off (no \href, no \includegraphics), and a mistake never throws, it shows in red
// with KaTeX's message. KaTeX (~270 KB) is not in an app's start: it loads the first time math is drawn
// (`loadMath`), and until then `mathHtml` gives the TeX as written.

export type MathRender = (tex: string, display?: boolean) => string;

type Katex = typeof import("./katexHtml.ts");
let katex: Katex | null = null;
let loading: Promise<Katex> | null = null;

/** The kit's KaTeX module, loaded once (plot/tex.ts draws a figure's math with it too). */
export function loadKatex(): Promise<Katex> {
  loading ??= import("./katexHtml.ts").then(
    (m) => (katex = m),
    (e) => {
      loading = null;
      throw e;
    },
  );
  return loading;
}
/** The KaTeX module once it has loaded, else null. */
export const katexNow = (): Katex | null => katex;

/** KaTeX, loaded once (the first call fetches it): resolves to the renderer. */
export const loadMath = (): Promise<MathRender> => loadKatex().then((m) => m.katexHtml);

/** KaTeX has loaded: `mathHtml` draws the math. */
export const mathLoaded = (): boolean => katex !== null;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The TeX as HTML. Before KaTeX has loaded, the TeX as written (`<code class="pb-math-pending">`) while it
 *  loads: draw again once `loadMath()` resolves. */
export function mathHtml(tex: string, display = false): string {
  if (katex) return katex.katexHtml(tex, display);
  void loadMath().catch(() => {});
  return `<code class="pb-math-pending${display ? " pb-math-pending-block" : ""}">${esc(tex)}</code>`;
}

/** Inline math in a line of Markdown: `$x$`, not `$$`, not `\$`, no space just inside the dollars, and not a
 *  price (`$5 and $6`: a closing $ followed by a digit). Groups: 1 the TeX. */
export const INLINE_MATH = /(?<![\\$])\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?![\d$])/g;
