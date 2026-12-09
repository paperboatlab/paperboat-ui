// The types of build.js (`@paperboatlab/ui/webparts/build`): build code, Node only, in plain JavaScript.
export { WEB_PART_SHARED } from "./shared.js";

/** esbuild's API, the app's own (the kit takes no dependency on it). */
type Esbuild = { build: (options: never) => Promise<unknown> } & Record<string, unknown>;

/** The part of esbuild's PluginBuild the plugin uses. */
interface PluginBuild {
  onResolve(
    options: { filter: RegExp },
    callback: (args: { path: string }) => { path: string; namespace: string },
  ): void;
  onLoad(
    options: { filter: RegExp; namespace: string },
    callback: (args: { path: string }) => { contents?: string; resolveDir: string; loader: "js" },
  ): void;
}

export interface SharedModules {
  /** esbuild entry points: `shared/<specifier>` → each module's re-export (the page's build splits, so one copy). */
  entryPoints: Record<string, string>;
  /** esbuild plugin that gives those entries their source. */
  plugin: { name: string; setup: (build: PluginBuild) => void };
  /** The import map: each specifier → where its module is served. */
  importMap: { imports: Record<string, string> };
  /** The map as a `<script type="importmap">`, for index.html before the page's own script. */
  importMapTag: string;
}

/**
 * The modules a page shares with the web parts it loads (`WEB_PART_SHARED` from `@paperboatlab/ui/webparts`):
 * add `entryPoints` and `plugin` to its esbuild build (`splitting: true`, `format: "esm"`) and put `importMapTag` in
 * its index.html. `specifiers` defaults to WEB_PART_SHARED. `resolveDir` is where the page's modules resolve from; `base` where its server serves `shared/`.
 * Fails, naming it, when a specifier doesn't resolve or exports nothing.
 */
export declare function sharedModules(options: {
  esbuild: Esbuild;
  specifiers?: readonly string[];
  resolveDir: string;
  base?: string;
}): Promise<SharedModules>;
