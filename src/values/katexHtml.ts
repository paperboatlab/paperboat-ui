// KaTeX itself, kept out of an app's start: math.ts loads this the first time math is drawn.
import katex from "katex";

/** A note's math (`$…$`, `$$…$$`): HTML and MathML. */
export const katexHtml = (tex: string, display = false): string =>
  katex.renderToString(tex, {
    displayMode: display,
    throwOnError: false,
    strict: "ignore",
    trust: false,
    output: "htmlAndMathml",
  });

/** A figure's math (a title, a tick label): HTML only, mistakes in the danger red. */
export const figureHtml = (math: string): string => {
  try {
    return katex.renderToString(math, {
      throwOnError: false,
      strict: false,
      output: "html",
      trust: false,
      errorColor: "#b42318",
    });
  } catch {
    return "";
  }
};
