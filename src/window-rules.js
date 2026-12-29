// The test the kit and every app run for "no window sets a size or a scroll of its own" (`@paperboatlab/ui/window-rules`,
// Node only). A window is a Dialog or a FloatingWindow: its box, its middle, and every class a `<Dialog>`, a
// `<FloatingWindow>` or a `<PackageOffer>` in the sources under `dir` gives it. What is in a window sizes itself as it
// likes; only the window's own width, height and overflow are its type's.
import fs from "node:fs";
import path from "node:path";

const WINDOW = ["dialog", "dialog-body", "pb-float", "pb-float-body"];
const TAGS = /<(?:Dialog|FloatingWindow|PackageOffer)(?=[\s/>])/g;
const SIZING = /^(?:(?:min-|max-)?(?:width|height|inline-size|block-size)|overflow(?:-[xy]|-inline|-block)?)$/;

/** The files under `dir` that end as `ends` says, sorted. */
function files(dir, ends) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && !["node_modules", "dist", "out"].includes(e.name))
    .flatMap((e) => {
      const at = path.join(dir, e.name);
      return e.isDirectory() ? files(at, ends) : ends.test(e.name) ? [at] : [];
    })
    .sort();
}

/** The class names a window's `className` can have: the words of its string, or of the strings in its expression. Only the
 *  tag's own attribute: not one inside a `{…}` of another, as its keys'. */
function classesOf(source) {
  const names = [];
  for (const tag of source.matchAll(TAGS)) {
    let depth = 0;
    for (let i = tag.index + tag[0].length; i < source.length; i++) {
      const c = source[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && !depth) break;
      else if (!depth && source.startsWith("className=", i)) {
        const value = /^className=(?:"([^"]*)"|\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\})/.exec(source.slice(i));
        if (!value) continue;
        const strings = value[1] ?? [...value[2].matchAll(/["'`]([^"'`]*)["'`]/g)].map((m) => m[1]).join(" ");
        names.push(...strings.split(/\s+/).filter((w) => /^[a-z][\w-]*$/i.test(w)));
        i += value[0].length - 1;
      }
    }
  }
  return names;
}

/** A style sheet's rules: each one's selectors and declarations, those inside @media and its like too. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  const open = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "{") {
      open.push({ head: text.slice(from, i).trim(), body: i + 1, holds: false });
      if (open.length > 1) open.at(-2).holds = true;
      from = i + 1;
    } else if (c === "}") {
      const block = open.pop();
      if (block && !block.holds && !block.head.startsWith("@") && !open.some((b) => b.head.startsWith("@keyframes")))
        out.push({ selectors: split(block.head, ","), declarations: split(text.slice(block.body, i), ";") });
      from = i + 1;
    } else if (c === ";" && !open.length) from = i + 1;
  }
  return out;
}

/** `text` cut at `by`, but not inside parentheses or quotes. */
function split(text, by) {
  const parts = [""];
  let depth = 0;
  let quote = "";
  for (const c of text) {
    if (quote) quote = c === quote ? "" : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (!depth && by.includes(c)) {
      parts.push("");
      continue;
    }
    parts[parts.length - 1] += c;
  }
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** The class names of what a selector picks: of its last part, but not what `:not()` or `:has()` names. */
function subject(selector) {
  const last = split(selector, " \n\t>+~").at(-1) ?? "";
  if (last.includes("::")) return []; // a part drawn in it, a scroll bar: not the window
  return [...last.replace(/:(?:not|has)\((?:[^()]|\([^()]*\))*\)/g, "").matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1]);
}

/** The rules under `dir` that give a window a size or a scroll: "file: selector { width, overflow }". */
export function windowRules(dir) {
  const windows = new Set(WINDOW);
  for (const file of files(dir, /\.[jt]sx$/))
    for (const name of classesOf(fs.readFileSync(file, "utf8"))) windows.add(name);
  const found = [];
  for (const file of files(dir, /\.css$/))
    for (const { selectors, declarations } of rulesOf(fs.readFileSync(file, "utf8"))) {
      const sizes = declarations.map((d) => d.split(":")[0].trim().toLowerCase()).filter((p) => SIZING.test(p));
      if (!sizes.length) continue;
      for (const selector of selectors)
        if (subject(selector).some((name) => windows.has(name)))
          found.push(
            `${path.relative(dir, file).split(path.sep).join("/")}: ${selector.replace(/\s+/g, " ")} { ${sizes.join(", ")} }`,
          );
    }
  return found;
}
