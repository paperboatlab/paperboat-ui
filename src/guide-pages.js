// The pages of an app's guide, for Ctrl K's rows (help/guideItems.ts): read by the app's build from its docs folder, a
// Paperboat hub of Markdown notes, and written into the page. Node only, and no imports but Node's.
import fs from "node:fs";
import path from "node:path";

const SENTENCE = 80; // as a command's
const HEADINGS = 8; // the search counts no more other words of a row
const plain = (s) =>
  s
    .replace(/!?\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1")
    .replace(/!?\[\[([^\]]*)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\{\w+\}`([^`]*)`/g, "$1")
    .replace(/[`*_]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** One note as a page: its title (the first `#`, else its name), its headings and its first sentence. */
export function guidePage(page, text) {
  let title = "";
  let says = "";
  let code = false;
  let head = text.startsWith("---\n"); // the front matter, up to its closing rule
  const headings = [];
  for (const [n, line] of text.split("\n").entries()) {
    if (head) {
      head = n === 0 || line.trim() !== "---";
      continue;
    }
    if (/^\s*(```|~~~)/.test(line)) code = !code;
    if (code) continue;
    const h = /^(#{1,3})\s+(.+?)\s*#*$/.exec(line);
    if (h) {
      if (h[1] === "#" && !title) title = plain(h[2]);
      else headings.push(plain(h[2]).replace(/^\d+\. /, ""));
    } else if (title && !says && !headings.length && /^[\p{L}\p{N}*`[{]/u.test(line)) says = plain(line);
  }
  const sentence = /^.*?[.!?](?=\s|$)/.exec(says)?.[0] ?? says;
  return {
    page,
    title: title || page.split("/").pop(),
    ...(sentence
      ? { says: sentence.length > SENTENCE ? `${sentence.slice(0, SENTENCE - 1).trimEnd()}…` : sentence }
      : {}),
    ...(headings.length ? { headings } : {}),
  };
}

/** The pages in the docs folder `dir`, in the order of their paths; none when there is no such folder. What starts with
 *  a dot is the hub's own. */
export function guidePages(dir) {
  const pages = [];
  const walk = (at, under) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name.startsWith(".")) continue;
      if (e.isDirectory()) walk(path.join(at, e.name), `${under}${e.name}/`);
      else if (e.isFile() && e.name.endsWith(".md"))
        pages.push(guidePage(under + e.name.slice(0, -3), fs.readFileSync(path.join(at, e.name), "utf8")));
    }
  };
  if (!fs.existsSync(dir)) return pages;
  walk(dir, "");
  // a heading that many pages have ("Related") finds none of them
  const on = new Map();
  for (const h of pages.flatMap((p) => p.headings ?? [])) on.set(h, (on.get(h) ?? 0) + 1);
  return pages.map(({ headings = [], ...p }) => {
    const own = headings.filter((h) => on.get(h) < 3).slice(0, HEADINGS);
    return own.length ? { ...p, headings: own } : p;
  });
}
