// @paperboatlab/ui/flowpreview: a flow drawn read-only (FlowPreview, SubsystemPlate) and what it draws
// (previewLayout), without the rest of the canvas, so a bundle that only shows flows leaves React Flow out.
export { FlowPreview, SubsystemPlate, type FlowPreviewProps } from "./FlowPreview.tsx";
export {
  GROUP_KIND,
  previewLayout,
  type PreviewFrame,
  type PreviewLayout,
  type PreviewPlate,
  type PreviewStub,
  type PreviewWire,
} from "./flowPreviewModel.ts";
