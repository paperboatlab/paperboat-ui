// MATLAB text in the figure: the `tex` interpreter's subscripts, superscripts and Greek
// commands, and the `latex` interpreter's `$…$` maths. KaTeX draws the maths; plain words stay
// in the axes font, as MATLAB's default TeX interpreter does.
import { createElement, Fragment, useEffect, useMemo, useState } from "react";
import { loadMath, mathLoaded } from "../values/math.ts";
import { texParts, type Interpreter } from "./tex.ts";

export type { Interpreter } from "./tex.ts";
export { texParts, texToMath } from "./tex.ts";

export type TexTextProps = {
  text?: string;
  interpreter?: Interpreter;
  className?: string;
  /** The element the text draws in (a title is often a div, a tick label a span). */
  as?: "span" | "div";
};

export function TexText({ text = "", interpreter = "tex", className, as = "span" }: TexTextProps) {
  // the first math of the window waits for KaTeX: its text shows as written, then it is drawn
  const [loaded, setLoaded] = useState(mathLoaded);
  const parts = useMemo(() => texParts(text, interpreter), [text, interpreter, loaded]);
  const waiting = !loaded && parts.some((p) => p.math && p.html === undefined);
  useEffect(() => {
    if (!waiting) return;
    let live = true;
    loadMath().then(
      () => {
        if (live) setLoaded(true);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [waiting]);
  const children = parts.map((part, index) =>
    part.html !== undefined
      ? createElement("span", { key: index, className: "pb-tex-math", dangerouslySetInnerHTML: { __html: part.html } })
      : createElement(Fragment, { key: index }, part.text),
  );
  return createElement(
    as,
    { className: ["pb-tex", className].filter(Boolean).join(" "), "aria-label": text },
    ...children,
  );
}
