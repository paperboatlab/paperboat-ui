// What Settings › Editor offers for the editor's sizes, once: the pane's choices (EditorSettingsPane) and the values
// settings.json takes (workspace/settings.ts SETTINGS, and so the docs' settings.json export) both come from here.
export const FONT_SIZES = [11, 12, 12.5, 13, 14, 15, 16] as const;
export const LINE_HEIGHTS = [20, 22, 24, 26, 28] as const;
export const TAB_SIZES = [2, 4, 8] as const;

/** A size as Settings shows it: "12.5 px". */
export const px = (n: number) => `${n} px`;
