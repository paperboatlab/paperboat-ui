// Arrange as an app calls it: off the page's main thread, in arrange-worker.js, which the app's build puts beside its
// page (`arrangeWorker` in `@paperboatlab/ui/canvas/build`). A page with no worker, one that is a single file say,
// arranges in place.
import { type Arranged, type ArrangeDrawing, arrangeFlow, type ArrangeMetrics } from "./arrangeFlow.ts";
import type { FromArrange, ToArrange } from "./arrangeWorker.ts";

const besidePage = () => new Worker(new URL("arrange-worker.js", document.baseURI));

/**
 * arrangeFlow's answer, without holding the window up. What is drawn may change while it is worked out (another person
 * of a shared hub): apply it only to the drawing it was asked about. `worker` starts the worker when arrange-worker.js
 * isn't beside the page.
 */
export function arrangeOff(
  drawing: ArrangeDrawing,
  metrics?: ArrangeMetrics,
  { worker = besidePage }: { worker?: () => Worker } = {},
): Promise<Arranged | null> {
  return new Promise((done, fail) => {
    const here = () => {
      try {
        done(arrangeFlow(drawing, metrics));
      } catch (e) {
        fail(e);
      }
    };
    let w: Worker;
    try {
      w = worker();
    } catch {
      return here();
    }
    w.onmessage = ({ data }: MessageEvent<FromArrange>) => {
      w.terminate();
      if ("answer" in data) done(data.answer);
      else fail(new Error(data.trouble));
    };
    // no arrange-worker.js there, or a window that starts none
    w.onerror = (e) => {
      e.preventDefault?.();
      w.terminate();
      here();
    };
    w.postMessage({ drawing, metrics } satisfies ToArrange);
  });
}
