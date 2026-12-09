// The guide the reader's tests, its browser page and the demo read: the approved mockup's Simplicial user guide
// (malachite-reader-4ed7), 17 pages in three chapters, "Wiring a station" the 9th, and three Other pages. The ids are
// the pages' paths without `.md`, as the site export names them.
import type { ReaderContents, ReaderEntry, ReaderGuide, ReaderVersion } from "../../src/reader/readerModel.ts";

const page = (id: string, title: string, kids?: ReaderEntry[]): ReaderEntry => ({
  id,
  title,
  path: kids ? `${id === "index" ? "" : `${id}/`}index.md` : `${id}.md`,
  ...(kids ? { kids } : {}),
});

export const GUIDE: ReaderContents = {
  root: page("index", "Simplicial user guide", [
    page("getting-started", "Getting started", [
      page("getting-started/install", "Installing Simplicial"),
      page("getting-started/window", "The window"),
      page("getting-started/first-station", "Your first station"),
    ]),
    page("stations", "Stations", [
      page("stations/what", "What a station is"),
      page("stations/placing", "Placing blocks"),
      page("stations/wiring", "Wiring a station"),
      page("stations/running", "Running and stopping"),
      page("stations/reading-a-scope", "Reading a Scope"),
    ]),
    page("toolkits", "Toolkits", [
      page("toolkits/install", "Installing toolkits"),
      page("toolkits/yours", "Toolkits you have"),
      page("toolkits/own", "Your own toolkit", [
        page("toolkits/own/manifest", "The manifest"),
        page("toolkits/own/blocks", "Blocks of your own"),
      ]),
    ]),
  ]),
  other: [
    page("glossary", "Glossary"),
    page("stations/old-wiring-notes", "Old wiring notes"),
    page("release-notes-draft", "Release notes (draft)"),
  ],
};

/** The headings of "Wiring a station", for On this page. */
export const WIRING_HEADINGS = [
  { id: "ports", text: "Ports and what they carry" },
  { id: "lag", text: "The first-order lag" },
  { id: "check", text: "Checking it by hand" },
];

/** A page's note as the renderer would give it (Malachite's renderer is the app's; this stands in for it), and its
 *  headings for On this page. "Wiring a station" is long enough to scroll. */
export function pageOf(id: string, title: string): { html: string; headings: typeof WIRING_HEADINGS } {
  if (id !== "stations/wiring")
    return {
      html: `<h1>${title}</h1><p>A page of the Simplicial user guide. Previous and next walk the contents in order.</p><h2 id="see">See also</h2><ul><li><a href="stations/wiring.html">Wiring a station</a></li></ul>`,
      headings: [{ id: "see", text: "See also" }],
    };
  const rows = [
    ["Signal in", "open triangle", "a real value", "one signal out"],
    ["Signal out", "filled triangle", "a real value", "any number of ins"],
    ["Electrical pin", "square", "voltage and current", "other pins"],
    ["Flange", "circle", "angle and torque", "other flanges"],
  ];
  const para =
    "A port's domain sets its colour and what it may wire to. A signal wire is causal, from one output to any number of inputs; a physical one joins pins of the same domain.";
  return {
    html:
      `<h1>Wiring a station</h1><p>A wire carries one value from an output port to an input port. Drag from a port to another to draw one; Simplicial routes it round the blocks. This page wires the station of <a href="getting-started/first-station.html">Your first station</a> and checks it against the arithmetic.</p>` +
      `<h2 id="ports">Ports and what they carry</h2><p>${para}</p><table><thead><tr><th>Port</th><th>Drawn as</th><th>Carries</th><th>Wires to</th></tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>` +
      `<h2 id="lag">The first-order lag</h2><p>The lag passes its input on, scaled by the gain K and slowed by the time constant τ.</p><p>${para}</p><p>${para}</p>` +
      `<h2 id="check">Checking it by hand</h2><p>${para}</p><p>${para}</p><p>${para}</p>`,
    headings: WIRING_HEADINGS,
  };
}

// ── the docs site (paperboat-ui#330; the approved mockup malachite-reader-docs-3fa5): the six guides, Simplicial's
// versions, and other guides' results for "wire" from the site's merged search ──
export const GUIDES: ReaderGuide[] = [
  { id: "paperboat", name: "Paperboat", version: "0.3.0" },
  { id: "malachite", name: "Malachite", version: "1.0.0" },
  { id: "julix", name: "Julix", version: "0.3.0" },
  { id: "articula", name: "Articula", version: "0.2.1" },
  { id: "simplicial", name: "Simplicial", version: "0.4.0" },
  { id: "develop", name: "Developers' guide", app: "paperboat", version: "next" },
];

export const VERSIONS: ReaderVersion[] = [
  { id: "next", unreleased: true },
  { id: "0.4.0", note: "newest" },
  { id: "0.3.2" },
  { id: "0.3.1", note: "older site" },
];

/** Other guides' results (the site's merged search), each found by its words: [guide, page, title, where]. */
export const OTHER_PAGES: [string, string, string, string][] = [
  ["malachite", "embeds", "A station's flow in a note", "Embeds › …its wires drawn read-only…"],
  ["paperboat", "with-other-apps/wires", "Wires between apps", "With other apps"],
  ["julix", "with-other-apps/signals", "Signals from a station", "With other apps › …the station's wired outputs…"],
  ["develop", "canvas/routing", "Wire routing", "The canvas"],
  ["articula", "build", "Building a document", "Guides › …a build log…"],
];
