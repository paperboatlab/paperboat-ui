// The page of bigRangeBrowser.test.ts: reads a results file by URL (HTTP Range) row by row, and samples the page's
// heap as it goes, so the test can tell the file was never held whole.
import { readResults } from "../../src/results/resultsRead.ts";

declare global {
  interface Window {
    readBig(
      url: string,
    ): Promise<{ rows: number; sum: number; last: number; peak: number; samples: number[]; hash?: string }>;
    gc?: () => void;
  }
}

// the heap still in use: after a full collection (Chromium started with --js-flags=--expose-gc), so what is sampled is
// what the reader holds, not garbage it has yet to collect
const heap = () => {
  window.gc?.();
  return (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
};

window.readBig = async (url) => {
  const r = await readResults(url);
  let rows = 0;
  let sum = 0;
  let last = Number.NaN;
  let peak = heap();
  const samples: number[] = [];
  for await (const row of r.rows("main")) {
    rows++;
    sum += row[1] as number;
    last = row[0] as number;
    if ((rows & 0xfffff) === 0) {
      const h = heap();
      samples.push(h);
      peak = Math.max(peak, h);
    }
  }
  return { rows, sum, last, peak, samples, hash: r.pbr.part("tables/main.csv")?.hash };
};
