// @paperboatlab/ui/flowpreview: a flow drawn read-only (FlowPreview, SubsystemPlate) and what it draws
// (previewLayout, previewDrawing), as one SVG (flowPreviewSvg, no DOM: it runs in Node), without the rest of the canvas, so a bundle that only shows flows leaves React Flow out.
export { FlowPreview, SubsystemPlate, type FlowPreviewProps } from "./FlowPreview.tsx";
export { flowPreviewSvg, type FlowPreviewSvgOptions } from "./flowPreviewSvg.ts";
export {
  GROUP_KIND,
  previewDrawing,
  previewLayout,
  type PlacedPlate,
  type PreviewDrawing,
  type PreviewFrame,
  type PreviewLayout,
  type PreviewPlate,
  type PreviewPorts,
  type PreviewStub,
  type PreviewWire,
} from "./flowPreviewModel.ts";
