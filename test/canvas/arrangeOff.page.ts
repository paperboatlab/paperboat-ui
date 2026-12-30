// The page arrangeFlow.test.ts drives: arrangeOff with arrange-worker.js beside it, as in an app. window.arrange
// answers what arrangeOff does (its maps as lists), and how many answers came from a worker.
import type { ArrangeDrawing } from "../../src/canvas/arrangeFlow.ts";
import { arrangeOff } from "../../src/canvas/arrangeOff.ts";

declare global {
  interface Window {
    arrange: (drawing: ArrangeDrawing) => Promise<{ blocks: unknown[]; frames: unknown[]; byWorker: number } | null>;
  }
}

let byWorker = 0;
window.Worker = class extends Worker {
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options);
    this.addEventListener("message", () => byWorker++);
  }
};

window.arrange = async (drawing) => {
  const answer = await arrangeOff(drawing);
  return answer && { blocks: [...answer.blocks], frames: [...answer.frames], byWorker };
};
