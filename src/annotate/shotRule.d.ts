// The types of shotRule.js: what a server accepts from Screenshot and annotate's Save.

/** The kind of file Save writes. */
export type ShotKind = "webp" | "png" | "scene.toml";

/** The most a screenshot file may hold: 32 MiB. */
export declare const SHOT_MAX: number;

/** The folder Save writes into, in the open folder. */
export declare const SHOTS_DIR: "screenshots";

/** The kind of file a screenshot path names, or null when it isn't one Save writes. */
export declare function shotPathKind(path: string): ShotKind | null;

/** Whether `path` is one Save writes: `screenshots/<name>.webp|.png|.scene.toml`. */
export declare function isShotPath(path: string): boolean;

/** The kind `bytes` are when they are what `path` names (and no bigger than SHOT_MAX), else null. */
export declare function shotKind(path: string, bytes: Uint8Array): ShotKind | null;
