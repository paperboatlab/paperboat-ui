// What Help takes from paperboatlab.org, where the root's sites.json lists the docs sites (guideHelp.ts reads the
// guides there), and several Help providers as one.
import type { HelpProvider } from "./helpModel.ts";

export const DOCS_URL = "https://paperboatlab.org/";

/** An entry of sites.json: `help` is its help.json, relative to the root; `docs` is a guide's versions there, the newest
 *  release first (guideHelp.ts). */
export type SiteEntry = {
  site: string;
  title: string;
  kind: string;
  help?: string;
  docs?: { version: string; channel: string; status?: string; url: string; search?: string }[];
};

/** Several providers as one: their items in order, the first page and link that answer. */
export function combineHelp(...providers: HelpProvider[]): HelpProvider {
  return {
    async items(query) {
      return (await Promise.all(providers.map((p) => p.items(query)))).flat();
    },
    async page(id) {
      for (const p of providers) {
        const got = await p.page(id);
        if (got) return got;
      }
      return null;
    },
    async later(query) {
      return (await Promise.all(providers.map((p) => p.later?.(query) ?? []))).flat();
    },
    link(href) {
      for (const p of providers) {
        const got = p.link?.(href);
        if (got) return got;
      }
      return null;
    },
  };
}
