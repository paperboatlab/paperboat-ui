// The interaction every plot shares: box zoom, pan and zoom ranges, the y range a scale fits, the two cursors, the
// crosshair, a value at a cursor. The code is still the Scope's own file (scope/interact.ts), which the Scope and its
// tests import as they are; stage 7 (paperboat-ui#307) moves the Scope onto this core and the file here.
export {
  applyBoxZoom,
  cursorBind,
  drawCrosshair,
  drawXCursors,
  formatCoord,
  laneRange,
  laneTicks,
  nearestSample,
  nearXCursor,
  panXRange,
  panYRange,
  sampleSeriesAtX,
  yScaleRange,
  zoomRangeAround,
} from "../../scope/interact.ts";
