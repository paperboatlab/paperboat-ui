// The types of build.js (`@paperboatlab/ui/canvas/build`): build code, Node only, in plain JavaScript.

/**
 * Makes arrange-worker.js, which arranges a drawing off the page's main thread: give it the app's own esbuild and
 * `outfile`, beside the app's page. Any other of esbuild's options may be given (`write: false` for its text); esbuild's
 * result comes back.
 */
export declare function arrangeWorker<Options, Result>(
  options: { esbuild: { build: (options: Options) => Promise<Result> }; outfile?: string } & Partial<NoInfer<Options>>,
): Promise<Result>;
