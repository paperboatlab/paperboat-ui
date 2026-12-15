// @paperboatlab/ui/annotate: the marks drawn over a screenshot for the docs (ui-example.html §15), in the accent of
// the app the screenshot shows and in its theme. annotate.css (in ui.css) holds the --mark-* tokens on .pb-marks and
// .mark, the HTML marker for legends; marksModel.ts the geometry, pure, and a marked screenshot as one SVG string.
// The scene module (core.ts: anchors, the scene file, the runner) and Screenshot and annotate, the command every app
// gets on Alt S (screenshotModel.ts, Screenshot.tsx, AnnotateEditor.tsx). Here a scene's mark is `SceneMark`; `Mark` stays
// the mark in pixels, as it was.
export { Marker, MarkArrow, MarkBox, MarkCallout, MarkFocus, MarkRedact } from "./Marks.tsx";
export * from "./marksModel.ts";
export * from "./anchor.ts";
export {
  APPS,
  KINDS,
  PEN_COLORS,
  PEN_SIZES,
  SIDES,
  STEP_KEYS,
  SceneError,
  THEMES as SCENE_THEMES,
  legend,
  markProblems,
  parseScene,
  sceneFromText,
  sceneToml,
  tomlValue,
  type App,
  type Kind,
  type Mark as SceneMark,
  type Open,
  type PenColor,
  type PenSize,
  type Scene,
  type Side,
  type Step,
  type Target,
  type Theme as SceneTheme,
} from "./scene.ts";
export * from "./resolve.ts";
export * from "./runner.ts";
export * from "./editor.ts";
export * from "./screenshotModel.ts";
export * from "./capture.ts";
export { AnnotateEditor, drawnBounds, drawnFor } from "./AnnotateEditor.tsx";
export { useScreenshot, type ScreenshotOptions, type ShotFile } from "./Screenshot.tsx";
