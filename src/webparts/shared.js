// The modules a web part's bundle keeps external, which the page shares with it: React and the kit's faces. Plain
// JavaScript (types in shared.d.ts), so an app's build script reads it in Node as well as the page.
export const WEB_PART_SHARED = Object.freeze([
  "react",
  "react/jsx-runtime",
  "react-dom",
  "react-dom/client",
  "@paperboatlab/ui",
  "@paperboatlab/ui/plot",
  "@paperboatlab/ui/scope",
  "@paperboatlab/ui/stage",
]);
