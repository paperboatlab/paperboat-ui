// arrange-worker.js: arranges a drawing off the page's main thread, so the window goes on while a large flow is laid
// out. It is a file of its own, which an app's build script makes (build.js) and the page starts at an Arrange
// (arrangeOff.ts).
import { type Arranged, type ArrangeDrawing, arrangeFlow, type ArrangeMetrics } from "./arrangeFlow.ts";

export type ToArrange = { drawing: ArrangeDrawing; metrics?: ArrangeMetrics };
export type FromArrange = { answer: Arranged | null } | { trouble: string };

const self = globalThis as unknown as {
  onmessage: ((e: MessageEvent<ToArrange>) => void) | null;
  postMessage: (message: FromArrange) => void;
};

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ answer: arrangeFlow(data.drawing, data.metrics) });
  } catch (e) {
    self.postMessage({ trouble: e instanceof Error ? e.message : String(e) });
  }
};
