// @paperboatlab/ui/annotate/core: the scene module with no React, for a page and for Node alike (Shots imports it): the
// marks' geometry and SVG (marksModel.ts), the anchors (anchor.ts), the scene file (scene.ts), the marks in pixels
// (resolve.ts) and the runner in the page (runner.ts). The names are Shots' own: `Mark` is a scene's mark, `KitMark`
// a mark in pixels as marksSvg draws it. Every file here is erasable TypeScript, so Node runs it as it is.
export {
  arrowPath,
  arrowSvg,
  boxRect,
  boxSvg,
  calloutBox,
  calloutSvg,
  focusPath,
  focusSvg,
  markerBox,
  markerSvg,
  markMetrics,
  penWidth,
  penSvg,
  penSelectSvg,
  SELECT,
  marksSvg,
  MARK_METRICS,
  MARK_SCALE,
  redactRect,
  redactSvg,
  roundedRect,
  type ArrowGeometry,
  type BoxGeometry,
  type CalloutSide,
  type Mark as KitMark,
  type MarkerGeometry,
  type MarkerKind,
  type MarkMetrics,
  type RoundBox,
} from "./marksModel.ts";
export * from "./anchor.ts";
export * from "./scene.ts";
export * from "./resolve.ts";
export * from "./runner.ts";
