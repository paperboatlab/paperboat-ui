// @paperboatlab/ui/annotate: the marks drawn over a screenshot for the docs (ui-example.html §15), in the accent of
// the app the screenshot shows and in its theme. annotate.css (in ui.css) holds the --mark-* tokens on .pb-marks and
// .mark, the HTML marker for legends; marks.ts the geometry, pure, and a marked screenshot as one SVG string.
export { Marker, MarkArrow, MarkBox, MarkCallout, MarkFocus, MarkRedact } from "./Marks.tsx";
export * from "./marks.ts";
