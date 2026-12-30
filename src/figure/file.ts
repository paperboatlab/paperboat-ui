// A figure's file: `{scene, buffers}`, as JulixPlot saves it (paperboat's docs/runtime.md, "Figures").
import { unpackScene, type FigureScene } from "./scene.ts";

/** The MIME type a figure's file goes by. */
export const FIGURE = "application/vnd.paperboat.figure+json";

/** The scene of a figure file's JSON, its arrays read out of the base64 buffers. */
export function readFigure(json: { scene?: Record<string, unknown>; buffers?: string }): FigureScene {
  const bin = json.buffers ? atob(json.buffers) : "";
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return unpackScene(json.scene ?? {}, bytes);
}
