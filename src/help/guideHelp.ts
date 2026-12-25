// The guides' pages in Help (paperboat-ui#380). The app's own come from the search.json its docs export ships
// (docs/export.md), so they are there with no network and are those of the version that runs; a chosen one opens in the
// docs window at its heading. The other guides come from the site's sites.json, only when somebody types, for the
// version installed when the site has it. A guide that can't be read is left out, and nothing says so. Pure.
import { DOCS_URL, type SiteEntry } from "./docs.ts";
import type { DocsPlace } from "./docsWindowModel.ts";
import type { HelpItem, HelpPage, HelpProvider } from "./helpModel.ts";

/** A guide's `reader/search.json`: each page with its headings, their anchors (`ids`) and its plain text. */
export type GuideSearch = {
  schema: "malachite-reader-search/1";
  pages: { page: string; title: string; headings?: string[]; ids?: string[]; text?: string; url: string }[];
};

type Versions = NonNullable<SiteEntry["docs"]>;
type Fetch = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;
type Hit = { page: GuideSearch["pages"][number]; heading?: { title: string; id: string }; rank: number };

const MAX = 40;
const isSearch = (f: unknown): f is GuideSearch =>
  (f as GuideSearch | null)?.schema === "malachite-reader-search/1" && Array.isArray((f as GuideSearch).pages);

/** The first lines of a page's text, cut at a word. */
export function excerpt(text = "", max = 240): string {
  if (text.length <= max) return text;
  const space = text.lastIndexOf(" ", max);
  return `${text.slice(0, space > 0 ? space : max)}…`;
}

/** What of a guide has every word: pages and, with `headings`, their headings, best first and else in the guide's
 *  order (a title, a heading, a heading with its page's title, the text). With no words, each page once. */
export function guideHits(file: GuideSearch, query: string, headings = true): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return file.pages.map((page) => ({ page, rank: 0 }));
  const has = (hay: string) => words.every((w) => hay.toLowerCase().includes(w));
  const hits: Hit[] = [];
  for (const page of file.pages) {
    if (has(page.title)) hits.push({ page, rank: 0 });
    else if (has(`${page.title} ${page.text ?? ""}`)) hits.push({ page, rank: 3 });
    if (!headings) continue;
    page.headings?.forEach((title, i) => {
      const id = page.ids?.[i];
      // the heading has to hold a word itself, or every heading of a page would answer its title
      if (id && has(`${page.title} ${title}`) && words.some((w) => title.toLowerCase().includes(w)))
        hits.push({ page, heading: { title, id }, rank: has(title) ? 1 : 2 });
    });
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

/** Of a guide's versions on the site: the one installed, else the newest release, else the first. */
export function guideVersion(versions: Versions, installed?: string) {
  const ok = versions.filter((v) => !v.status || v.status === "ok");
  const bare = (v: string) => v.replace(/^v/, "");
  return (
    (installed ? ok.find((v) => bare(v.version) === bare(installed)) : undefined) ??
    ok.find((v) => v.channel === "release") ??
    ok[0]
  );
}

export function guideHelp(o: {
  /** The app's own guide: its search file (null in a build without docs), and how a place of it opens. */
  own?: { search: () => Promise<unknown>; open: (at: DocsPlace) => void };
  /** The other guides: which of the site's, and the version installed of each by its name there (`paperboat`,
   *  `apps/julix`). */
  others?: {
    want?: (site: SiteEntry) => boolean;
    installed?: Record<string, string>;
    base?: string;
    get?: Fetch;
  };
}): HelpProvider {
  // what a listed entry shows on the right
  const shown = new Map<string, HelpPage>();
  const { want = () => true, installed = {}, base = DOCS_URL, get = fetch } = o.others ?? {};
  const json = async (url: string) => {
    const res = await get(new URL(url, base).href);
    if (!res.ok) throw new Error(`${url}: not there`);
    return res.json();
  };
  const read = async () => {
    const sites = ((await json("sites.json")) as SiteEntry[]).filter((s) => s.docs?.length && want(s));
    const got = await Promise.allSettled(
      sites.map(async (site) => {
        const at = guideVersion(site.docs!, installed[site.site]);
        const file = await json(at.search ?? `${at.url}reader/search.json`);
        if (!isSearch(file)) throw new Error(`${site.site}: no search file`);
        return { site, url: new URL(at.url, base).href, file };
      }),
    );
    const read = got.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    if (sites.length && !read.length) throw new Error("no guide could be read");
    return read;
  };
  let others: ReturnType<typeof read> | undefined;
  return {
    async items(query) {
      const file = await o.own?.search().catch(() => null);
      if (!isSearch(file)) return [];
      return guideHits(file, query)
        .slice(0, MAX)
        .map(({ page, heading }): HelpItem => {
          const at = heading ? { page: page.page, heading: heading.id } : { page: page.page };
          const id = `own:${page.page}${heading ? `#${heading.id}` : ""}`;
          shown.set(
            id,
            heading
              ? { title: heading.title, kind: page.title }
              : { title: page.title, kind: "guide", text: excerpt(page.text) },
          );
          return {
            id,
            title: heading?.title ?? page.title,
            kind: "guide",
            summary: heading ? page.title : excerpt(page.text, 90),
            guide: true,
            open: () => o.own!.open(at),
          };
        });
    },
    async later(query) {
      if (!o.others || !query) return [];
      others ??= read();
      const guides = await others.catch(() => {
        others = undefined; // asked again at the next word
        return [];
      });
      return guides
        .flatMap((g) => guideHits(g.file, query, false).map((hit) => ({ ...g, ...hit })))
        .sort((a, b) => a.rank - b.rank)
        .slice(0, MAX)
        .map(({ site, url, page }): HelpItem => {
          const id = `site:${site.site}:${page.page}`;
          shown.set(id, {
            title: page.title,
            kind: site.title,
            text: excerpt(page.text),
            link: { label: "Open online", href: new URL(page.url, url).href },
          });
          return { id, title: page.title, kind: site.title, summary: excerpt(page.text, 90), guide: true };
        });
    },
    page: (id) => shown.get(id) ?? null,
  };
}
