// @paperboatlab/ui/canvas: the node canvas on React Flow, without any app's blocks. Wire routing
// (orthogonal, around blocks), graph layout, Arrange (for a flow with a direction and for a network without one), port
// placement on block sides, wire snapping, geometry (rotate, flip), clipboard, undo and the canvas's keys, over the block
// contract in types.ts.
// The block faces: the plate (CompactBlock), the card (BlockCard, also a station object or joint), a param
// (ParamRow), and what a block's head says (blockTag); drawn as in agent-docs rebrand/apps/simplicial. The canvas
// tools (CanvasTools: the gestures, zoom, fit) bottom-left. EmptyCanvas: the line in the middle of one with nothing on
// it, naming its two keys. CanvasPeers: the pointers and selections of the others on a
// shared canvas. FlowPreview: a flow drawn read-only, without React Flow
// (a linked flow in a note), and SubsystemPlate, a subsystem or story from outside.
export * from "./types.ts";
export * from "./wireRouting.ts";
export * from "./nodeLookupRoutes.ts";
export * from "./graphLayout.ts";
export {
  arrangeFlow,
  arrangeScore,
  type Arranged,
  type ArrangedBlock,
  type ArrangeBlock,
  type ArrangeDrawing,
  type ArrangeFrame,
  type ArrangeMetrics,
  type ArrangePort,
  type ArrangeScore,
  type ArrangeWire,
} from "./arrangeFlow.ts";
export { arrangeOff } from "./arrangeOff.ts";
export { useFitAfterArrange } from "./arrangeView.ts";
export {
  arrangeRoom,
  type Room,
  type RoomBlock,
  type RoomDrawing,
  type RoomMetrics,
  type RoomWire,
} from "./arrangeRoom.ts";
export * from "./ports.ts";
export * from "./geometry.ts";
export * from "./flowTypes.ts";
export * from "./clipboard.ts";
export * from "./undo.ts";
export * from "./canvasHotkeys.ts";
export * from "./wireSnap.tsx";
export * from "./portLayout.tsx";
export { usePortsMeasured } from "./portsMeasured.ts";
export * from "./faces.ts";
export { CardSign, CompactBlock, Glyph, captionMatrix, captionValue, plateCaption } from "./Compact.tsx";
export { BlockIcon } from "./BlockIcon.tsx";
export { BlockCard } from "./BlockCard.tsx";
export { ParamRow } from "./ParamRow.tsx";
export { MatrixCells, matrixText } from "./MatrixCells.tsx";
export { PlateValue } from "./PlateValue.tsx";
export { plateValue, type PlateValue as PlateValueShown } from "./plateValue.ts";
export { ParamField } from "./ParamField.tsx";
export { CanvasTools, CANVAS_GESTURES, Keys } from "./CanvasTools.tsx";
export { EmptyCanvas } from "./EmptyCanvas.tsx";
export { CanvasPeers, PeerMarks, useCanvasPointer, type CanvasPeer, type PeerBox } from "./CanvasPeers.tsx";
export {
  iconCells,
  iconValid,
  isOn,
  plateSize,
  iconNodes,
  CELL,
  CORNER,
  DASH,
  FILL,
  FONT,
  SIZE,
  STROKE,
  WEIGHT,
  type SvgNode,
} from "./icon.ts";
export * from "./bindings.ts";
export { matrixLiteral, matrixOf, matrixPeek, PEEK_MAX, parseMatrix, parseMatrixCells } from "../values/matrix.ts";
export { useWireBends } from "./wireBends.tsx";
export { ConnectionLine } from "./ConnectionLine.tsx";
export {
  CanvasWires,
  useCanvasWires,
  type CanvasWiresOptions,
  type NamedConnection,
  type WireOrigin,
} from "./CanvasWires.tsx";
export { WireEdge } from "./WireEdge.tsx";
export type { CanvasWire, WireEnds } from "./canvasWiresModel.ts";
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
export { FlowPreview, SubsystemPlate, type FlowPreviewProps } from "./FlowPreview.tsx";
export { flowPreviewSvg, type FlowPreviewSvgOptions } from "./flowPreviewSvg.ts";
