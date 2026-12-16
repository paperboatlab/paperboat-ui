// A vertical axis title: `className` is its column, the text is laid out level inside and turned as a whole (plot.css).
// In a vertical writing mode KaTeX's subscripts would sit where superscripts do.
import { createElement } from "react";
import { TexText, type TexTextProps } from "./TexText.tsx";

export function AxisTitle({ className, ...text }: Omit<TexTextProps, "as">) {
  return createElement("div", { className }, createElement(TexText, { ...text, as: "div" }));
}
