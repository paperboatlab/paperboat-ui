// Morph mode (paperboat-ui#116): the shared geometry, the hand-off across the navigation, who opens a file, the setting.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  arrival,
  box,
  fullRect,
  keepMinutesOf,
  markAt,
  morphUrl,
  ownerOf,
  wayOut,
  withoutMorph,
  MARGIN,
} from "../src/workspace/morph.ts";
import { parseSettings } from "../src/workspace/settings.ts";

test("the card at full size is the window less the margin, never negative", () => {
  assert.deepEqual(fullRect(1440, 900), { x: MARGIN, y: MARGIN, w: 1440 - 2 * MARGIN, h: 900 - 2 * MARGIN });
  assert.deepEqual(fullRect(40, 30), { x: MARGIN, y: MARGIN, w: 0, h: 0 });
  assert.deepEqual(box({ x: 1, y: 2, w: 3, h: 4 }), { left: "1px", top: "2px", width: "3px", height: "4px" });
});

test("each panel steps aside the way it sits by the focus panel", () => {
  const focus = { x: 300, y: 70, w: 800, h: 700 };
  assert.equal(wayOut({ x: 0, y: 0, w: 1440, h: 56 }, focus), "up"); // the bar
  assert.equal(wayOut({ x: 14, y: 70, w: 52, h: 800 }, focus), "left"); // the rail
  assert.equal(wayOut({ x: 80, y: 70, w: 210, h: 700 }, focus), "left"); // the files
  assert.equal(wayOut({ x: 1110, y: 70, w: 300, h: 700 }, focus), "right"); // variables
  assert.equal(wayOut({ x: 300, y: 780, w: 800, h: 100 }, focus), "down"); // the console under it
  assert.equal(wayOut({ x: 300, y: 69.5, w: 800, h: 0.5 }, focus), "up"); // a sub-pixel seam still counts as above
});

test("the morph crosses the navigation in the query, and a reload is no morph", () => {
  const u = morphUrl("http://127.0.0.1:30474/?open=notes%2Fstep%20response.md#top", "malachite");
  assert.equal(u, "http://127.0.0.1:30474/?open=notes%2Fstep+response.md&morph=malachite#top");
  const q = new URL(u).search;
  assert.deepEqual(arrival(q), { file: "step response.md" });
  assert.deepEqual(arrival("?morph=julix"), {});
  assert.equal(arrival("?open=a.md"), null);
  assert.equal(withoutMorph(q), "?open=notes%2Fstep+response.md");
  assert.equal(withoutMorph("?morph=julix"), "");
  assert.equal(
    morphUrl("/?open=a.pst", "simplicial", "http://127.0.0.1:30471/x"),
    "http://127.0.0.1:30471/?open=a.pst&morph=simplicial",
  );
});

test("the manifests say who opens a file; not this app, not an unknown type", () => {
  const apps = [
    { name: "malachite", label: "Malachite", opens: ["md"] },
    { name: "simplicial", label: "Simplicial", opens: ["psf", "pst"] },
    { name: "julix", label: "Julix", opens: ["jl"] },
    { name: "articula", label: "Articula" }, // an older CLI: no opens
  ];
  assert.equal(ownerOf("notes/Step.MD", apps, "julix")?.name, "malachite");
  assert.equal(ownerOf("/hub/cart-pole.pst", apps, "julix")?.label, "Simplicial");
  assert.equal(ownerOf("identify.jl", apps, "julix"), undefined); // its own
  assert.equal(ownerOf("Tank.mo", apps, "julix"), undefined); // nobody says
  assert.equal(ownerOf("Makefile", apps), undefined);
  assert.equal(ownerOf("a.md/README", apps), undefined); // a folder's dot is no type
});

test("settings.json: another app's file morphs unless New window was chosen", () => {
  assert.equal(parseSettings({}).open, "morph");
  assert.equal(parseSettings(null).open, "morph");
  assert.equal(parseSettings({ open: "window" }).open, "window");
  assert.equal(parseSettings({ open: "tab" }).open, "morph");
  assert.equal(parseSettings({ open: "morph", theme: "dark", scale: 1.25 }).theme, "dark");
});

test("settings.json: a server outlives a morph away for keepMinutes, 10 unless set to a number of minutes", () => {
  assert.equal(parseSettings({}).keepMinutes, 10);
  assert.equal(parseSettings({ keepMinutes: 0 }).keepMinutes, 0);
  assert.equal(parseSettings({ keepMinutes: 2.5 }).keepMinutes, 2.5);
  for (const k of [-1, "5", null, Infinity, NaN]) assert.equal(parseSettings({ keepMinutes: k }).keepMinutes, 10);
  assert.equal(parseSettings({ keepMinutes: 99_999 }).keepMinutes, 10); // past a day (a longer timer would fire at once): the default
  assert.equal(keepMinutesOf({ keepMinutes: 99_999 }), 10); // the Launcher reads it the same way
});

// the Settings row, rendered as an app bundles it (esbuild; Node can't read JSX)
test("General › Other apps: both choices, and a hint under each row that says what they do", async () => {
  const { build } = await import("esbuild");
  const path = await import("node:path"),
    { pathToFileURL } = await import("node:url");
  const out = path.join(import.meta.dirname, "../node_modules/.cache/morph-test.mjs");
  await build({
    stdin: {
      contents:
        'export { OpenSetting } from "./src/settings/Settings.tsx"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
      resolveDir: path.join(import.meta.dirname, ".."),
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    outfile: out,
    jsx: "automatic",
    logLevel: "silent",
  });
  const { h, html, OpenSetting } = await import(pathToFileURL(out).href);
  const m: string = html(h(OpenSetting, { open: "morph", keepMinutes: 10, onOpen: () => {}, onKeep: () => {} }));
  assert.match(m, /Morph in this window/);
  assert.match(m, /New window/);
  const hints = [...m.matchAll(/<small>(.*?)<\/small>/g)].map((x) => x[1]);
  assert.equal(hints.length, 2);
  assert.match(
    hints[0],
    /turns into the other app.*dock or taskbar keeps the icon.*title and the window&#x27;s icon follow/,
  );
  assert.match(hints[1], /switching back is quick.*0 stops it at once/);
  assert.match(m, /aria-label="Keep the previous app running, minutes"[^>]*value="10"/);
});

test("the card's mark comes from the next app's own server, so the page leaving shows it as the next one does", () => {
  assert.equal(
    markAt("http://127.0.0.1:30474/?open=a.md", "malachite"),
    "http://127.0.0.1:30474/marks/malachite/rest.webp",
  );
  assert.equal(
    markAt("/x/?open=a.pst", "simplicial", "http://127.0.0.1:30471/"),
    "http://127.0.0.1:30471/marks/simplicial/rest.webp",
  );
  assert.equal(markAt("http://127.0.0.1:1/", "../etc"), null);
});

test("every app's mark is drawn in the card's first frame: a data URI for each marks/<app>/rest.webp (npm run marks)", async () => {
  const fs = await import("node:fs");
  const { MARK_DATA } = await import("../src/icons/marks.ts");
  const dir = new URL("../src/marks/", import.meta.url);
  const apps = fs
    .readdirSync(dir)
    .filter((a) => fs.existsSync(new URL(`${a}/rest.webp`, dir)))
    .sort();
  assert.deepEqual(Object.keys(MARK_DATA).sort(), apps);
  for (const a of apps) assert.match(MARK_DATA[a], /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/);
});

test("the kit hides the notch while a morph's card is up (paperboat-ui#168): no app keeps its own copy", async () => {
  const fs = await import("node:fs");
  const css = fs
    .readFileSync(new URL("../src/workspace/workspace.css", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /body:has\(>\s*\.morph\)\s*\.notch\s*\{[^}]*visibility:\s*hidden/);
});
