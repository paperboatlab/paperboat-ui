// What Settings › Editor offers (the sizes, the fonts, the keys), once: the pane's choices (EditorSettingsPane) and the values
// settings.json takes (SETTINGS in settingsSchema.ts, and so the docs' settings.json export) both come from here.
import { describe } from "../commands/keys.ts";

export const FONT_SIZES = [11, 12, 12.5, 13, 14, 15, 16] as const;
export const LINE_HEIGHTS = [20, 22, 24, 26, 28] as const;
export const TAB_SIZES = [2, 4, 8] as const;

/** A size as Settings shows it: "12.5 px". */
export const px = (n: number) => `${n} px`;

/** The fonts, as Settings shows them. */
export const FONTS = [
  { value: "mono", label: "IBM Plex Mono" },
  { value: "system", label: "System mono" },
  { value: "serif", label: "Serif" },
] as const;

/** The keymaps, as Settings shows them, with what each is. */
export const KEYMAP_CHOICES = [
  { value: "standard", label: "Standard", meta: `${describe("Ctrl")} keys` },
  { value: "vim", label: "Vim", meta: "modes, :w" },
  { value: "helix", label: "Helix", meta: "select first" },
] as const;
