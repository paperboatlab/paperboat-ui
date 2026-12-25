// What the pages a Node server renders are drawn with (sign-in-server.js, join-server.js), in plain JavaScript and
// never imported by a browser page: the Launcher's tokens from tokens.css for a document with no stylesheet of its own,
// and the fonts and wordmark inlined into it.
import fs from "node:fs";
import path from "node:path";

export const KIT_SRC = import.meta.dirname;

// Paperboat Launcher (data-app="paperboat") tokens from src/tokens.css; the pages' tests hold every value to tokens.css.
export const THEME_LIGHT = {
  "--surface-ground": "#dcdcd8",
  "--surface-panel": "#eaeae6",
  "--surface-raised": "#f2f2ef",
  "--surface-well": "#dcdcd7",
  "--well-shadow": "inset 0 1px 2px rgb(0 0 0 / 0.08)",
  "--line": "#cfcfca",
  "--text": "#161616",
  "--text-muted": "#4f4f4a",
  "--focus": "#161616",
  "--accent": "#38383d",
  "--accent-text": "#38383d",
  "--tint": "14%",
  "--danger": "#d92d20",
  "--danger-text": "#b42318",
  "--shadow-key": "0 1px 0 rgb(0 0 0 / 0.06)",
  "--logo": "#0b0b0c",
};

export const THEME_DARK = {
  "--surface-ground": "#111111",
  "--surface-panel": "#1a1a1a",
  "--surface-raised": "#222222",
  "--surface-well": "#111111",
  "--well-shadow": "inset 0 1px 2px rgb(0 0 0 / 0.5)",
  "--line": "#2e2e2e",
  "--text": "#e3e3de",
  "--text-muted": "#bdbdb8",
  "--focus": "#e3e3de",
  "--accent": "#c9c9ce",
  "--accent-text": "#c9c9ce",
  "--tint": "20%",
  "--danger": "#ff5c4d",
  "--danger-text": "#ff5c4d",
  "--shadow-key": "0 1px 0 rgb(0 0 0 / 0.4)",
  "--logo": "#f4f4f5",
};

export const varsCss = (tokens) =>
  Object.entries(tokens)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");

// Per-process cache of inlined fonts and wordmark SVG by absolute file path so repeated requests avoid disk I/O.
const assetCache = new Map();

export function readCached(file, read) {
  const cached = assetCache.get(file);
  if (cached !== undefined) return cached;
  const value = read(file);
  assetCache.set(file, value);
  return value;
}

/** The first file in `subdir` of one of `dirs` (a built app's folder, then the kit's `src/`) whose name matches. */
export function findFile(dirs, subdir, pattern) {
  for (const base of dirs) {
    if (!base) continue;
    const dir = path.join(base, subdir);
    try {
      const name = fs.readdirSync(dir).find((entry) => pattern.test(entry));
      if (name) return path.join(dir, name);
    } catch {
      /* folder missing (unbuilt app or stripped assets): try fallback */
    }
  }
  return null;
}

export function fontFace(dirs, family, weight, pattern) {
  const file = findFile(dirs, "fonts", pattern);
  if (!file) return "";
  const url = readCached(file, (f) => `data:font/woff2;base64,${fs.readFileSync(f).toString("base64")}`);
  return `@font-face{font-family:"${family}";font-weight:${weight};src:url(${url}) format("woff2")}`;
}

/** The kit's interface and code faces, inlined. */
export const pageFonts = (dirs) =>
  fontFace(dirs, "Schibsted Grotesk", "400 900", /^schibsted-grotesk(?:-[\w-]+)?\.woff2$/) +
  fontFace(dirs, "IBM Plex Mono", "500", /^ibm-plex-mono-500(?:-[\w-]+)?\.woff2$/);

export function inlineWordmark(dirs) {
  const file = findFile(dirs, path.join("marks", "paperboat"), /^horizontal\.svg$/);
  if (!file) return '<span class="pb-logo-fallback">paperboat</span>';
  return readCached(file, (f) => fs.readFileSync(f, "utf8").trim());
}
