// The guides' pages in Help (help/guideHelp.ts): the app's from the search file it ships, the others' from the site.
import assert from "node:assert/strict";
import { test } from "node:test";
import { excerpt, guideHelp, guideVersion, type GuideSearch } from "../src/help/guideHelp.ts";
import type { DocsPlace } from "../src/help/docsWindowModel.ts";

const own: GuideSearch = {
  schema: "malachite-reader-search/1",
  pages: [
    { page: "index", title: "Articula", text: "Articula is where a physical system is modelled.", url: "index.html" },
    {
      page: "guides/simulate",
      title: "Run a simulation",
      headings: ["Choose a solver", "Read the plot"],
      ids: ["choose-a-solver", "read-the-plot"],
      text: "Choose a solver Read the plot Run the model with F5.",
      url: "guides/simulate.html",
    },
  ],
};
const other = (title: string): GuideSearch => ({
  schema: "malachite-reader-search/1",
  pages: [
    { page: "hubs", title, headings: ["Share"], ids: ["share"], text: `${title} hold your work.`, url: "hubs.html" },
  ],
});

test("the app's guide lists each page once, then finds headings before text, and opens them in the window", async () => {
  const opened: DocsPlace[] = [];
  const help = guideHelp({ own: { search: async () => own, open: (at) => opened.push(at) } });
  const all = await help.items("");
  assert.deepEqual(
    all.map((i) => [i.title, i.kind, i.guide]),
    [
      ["Articula", "guide", true],
      ["Run a simulation", "guide", true],
    ],
  );
  const found = await help.items("solver");
  assert.deepEqual(
    found.map((i) => [i.title, i.summary]),
    [
      ["Choose a solver", "Run a simulation"],
      ["Run a simulation", "Choose a solver Read the plot Run the model with F5."],
    ],
  );
  for (const item of found) item.open?.();
  assert.deepEqual(opened, [{ page: "guides/simulate", heading: "choose-a-solver" }, { page: "guides/simulate" }]);
  assert.deepEqual(await help.page(found[0].id), { title: "Choose a solver", kind: "Run a simulation" });
});

test("a build without docs lists nothing", async () => {
  const open = () => {};
  assert.deepEqual(await guideHelp({ own: { search: async () => null, open } }).items(""), []);
  const failing = async () => {
    throw new Error("404");
  };
  assert.deepEqual(await guideHelp({ own: { search: failing, open } }).items("x"), []);
});

const versions = (app: string) => [
  { version: "next", channel: "next", status: "ok", url: `docs/${app}/next/` },
  { version: "0.16.0", channel: "release", status: "ok", url: `docs/${app}/0.16.0/` },
  { version: "0.15.1", channel: "release", status: "ok", url: `docs/${app}/0.15.1/` },
];
const sites = [
  { site: "toolkits/control", title: "control", kind: "toolkit", help: "toolkits/control/help.json" },
  { site: "paperboat", title: "Paperboat", kind: "platform", docs: versions("paperboat") },
  { site: "apps/julix", title: "Julix", kind: "app", docs: versions("julix") },
  { site: "apps/articula", title: "Articula", kind: "app", docs: versions("articula") },
];
const site = () => {
  const asked: string[] = [];
  const files: Record<string, unknown> = {
    "https://x.test/sites.json": sites,
    "https://x.test/docs/paperboat/0.15.1/reader/search.json": other("Hubs"),
    "https://x.test/docs/julix/0.16.0/reader/search.json": other("Julix hubs"),
  };
  const get = async (url: string) => {
    asked.push(url);
    return { ok: url in files, json: async () => files[url] };
  };
  return { asked, get };
};

test("other guides come from the site once somebody types, at the installed version or the newest release", async () => {
  const { asked, get } = site();
  const help = guideHelp({
    others: {
      want: (s) => s.site !== "apps/articula",
      installed: { paperboat: "v0.15.1" },
      base: "https://x.test/",
      get,
    },
  });
  assert.deepEqual(await help.items("hubs"), []);
  assert.deepEqual(await help.later?.(""), []);
  assert.deepEqual(asked, [], "nothing is asked for before somebody types");
  const found = (await help.later?.("hubs")) ?? [];
  assert.deepEqual(
    found.map((i) => [i.title, i.kind, i.summary, i.guide, i.open]),
    [
      ["Hubs", "Paperboat", "Hubs hold your work.", true, undefined],
      ["Julix hubs", "Julix", "Julix hubs hold your work.", true, undefined],
    ],
  );
  assert.deepEqual(await help.page(found[0].id), {
    title: "Hubs",
    kind: "Paperboat",
    text: "Hubs hold your work.",
    link: { label: "Open online", href: "https://x.test/docs/paperboat/0.15.1/hubs.html" },
  });
  await help.later?.("work");
  assert.equal(asked.length, 3, "read once");
});

test("a site that doesn't answer adds nothing, and is asked again at the next word", async () => {
  const { get } = site();
  let down = true;
  const help = guideHelp({
    others: {
      base: "https://x.test/",
      get: async (url) => {
        if (down) throw new TypeError("no connection");
        return get(url);
      },
    },
  });
  assert.deepEqual(await help.later?.("hubs"), []);
  down = false;
  // only Julix's guide of the three is there at its newest release: the others are left out
  assert.deepEqual(
    (await help.later?.("hubs"))?.map((i) => i.title),
    ["Julix hubs"],
  );
});

test("the version of a guide: the one installed, else the newest release, else the first", () => {
  assert.equal(guideVersion(versions("julix"), "0.15.1").version, "0.15.1");
  assert.equal(guideVersion(versions("julix"), "9.9.9").version, "0.16.0");
  assert.equal(guideVersion(versions("julix")).version, "0.16.0");
  assert.equal(guideVersion(versions("julix").slice(0, 1)).version, "next");
  assert.equal(excerpt("one two three", 8), "one two…");
});
