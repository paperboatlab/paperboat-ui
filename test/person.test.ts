// A person's disc (people/PersonDisc.tsx, people/personModel.ts): the letters on it, the colour it takes, what it says
// to a screen reader, the tokens it is drawn from and that its letters read on every colour. Driven in jsdom.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { INITIALS_MAX, PERSON_COLORS, personColor, personInitials } from "../src/people/personModel.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/person-test.mjs");
await build({
  stdin: {
    contents: 'export { PersonDisc } from "./src/index.ts";',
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
const { PersonDisc } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function shown(props: Record<string, unknown>): Promise<HTMLElement> {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () => root.render(h(PersonDisc, props)));
  const el = host.firstElementChild as HTMLElement;
  await act(async () => root.unmount());
  return el;
}

test("the colour: five in order, then again", () => {
  assert.equal(PERSON_COLORS, 5);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 0, -1, -4].map(personColor), [
    "var(--person-1)",
    "var(--person-2)",
    "var(--person-3)",
    "var(--person-4)",
    "var(--person-5)",
    "var(--person-1)",
    "var(--person-2)",
    "var(--person-5)",
    "var(--person-4)",
    "var(--person-1)",
  ]);
  assert.equal(personColor(2.9), "var(--person-2)", "a part of a number is the number before it");
  assert.equal(personColor(Number.NaN), "var(--person-1)", "no number: the first colour");
  assert.equal(personColor(Number.POSITIVE_INFINITY), "var(--person-1)");
});

test("the letters: the first of the name, in capitals", () => {
  assert.equal(personInitials("Iris"), "I");
  assert.equal(personInitials("jonas"), "J");
  assert.equal(personInitials("  Kemi  "), "K");
  assert.equal(personInitials("Ada Lovelace"), "A", "the first word's first letter");
  assert.equal(personInitials("'Luca"), "L", "what stands before the name is no letter of it");
  assert.equal(personInitials("李雷"), "李");
  assert.equal(personInitials(""), "?", "no name: a question mark");
  assert.equal(personInitials("   "), "?");
});

test("two people whose names start with the same letter get two letters, and never more", () => {
  assert.equal(INITIALS_MAX, 2);
  assert.equal(personInitials("Jonas", ["Jill"]), "JO");
  assert.equal(personInitials("Jill", ["Jonas"]), "JI");
  assert.equal(personInitials("jonas", ["JILL"]), "JO", "a capital or not is the same letter");
  assert.equal(personInitials("Jonas", ["Jill", "Kemi", "Mira"]), "JO", "only the ones that start alike count");
  assert.equal(personInitials("Jonas", ["J"]), "JO", "a name with one letter keeps it");
  assert.equal(personInitials("J", ["Jonas"]), "J", "and so does a name with one letter");
  assert.equal(personInitials("Jonas", [""]), "J", "no name is no rival");
  for (const [name, other] of [
    ["Mira", "Mina"],
    ["Mikael", "Mikala"],
  ] as const) {
    assert.equal(personInitials(name, [other]), "MI", `${name} and ${other}: two letters, however alike they start`);
  }
});

test("a person's own name among the others is not another person", () => {
  assert.equal(personInitials("Jonas", ["Jonas", "Kemi"]), "J");
  assert.equal(personInitials("Jonas", ["jonas ", "Kemi"]), "J", "however it is written");
  assert.equal(personInitials("Jonas", ["Jonas", "Jill"]), "JO", "but Jill still is one");
  assert.equal(personInitials("Jonas", ["Jonas", "Jill", "Kemi"]), "JO");
});

const read = (f: string) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const tokens = read("tokens.css");
const css = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, "");

test("the tokens: the five colours in each theme, and letters that read on every one of them", () => {
  const light = tokens.match(/:root\s*\{([^}]*--person-1:[^}]*)\}/)![1];
  const dark = tokens.slice(tokens.indexOf(light)).match(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/)![1];
  const primitives = new Map(
    [...tokens.match(/:root\s*\{([^}]*)\}/)![1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
  );
  const value = (block: string, name: string) => {
    const v = block.match(new RegExp(`--${name}:\\s*([^;]+);`))![1].trim();
    return v.startsWith("var(") ? primitives.get(v.slice(4, -1))! : v;
  };
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((n) => value(light, `person-${n}`)),
    ["#b0287c", "#2a6ad2", "#6b2fb5", "#0b7590", "#80583a"],
  );
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((n) => value(dark, `person-${n}`)),
    ["#f07fc0", "#8fbcff", "#b78ff8", "#62c8e2", "#d0a583"],
  );
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  for (const [theme, block] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    const ink = lum(value(block, "text-on-person"));
    for (let n = 1; n <= PERSON_COLORS; n++) {
      const ground = lum(value(block, `person-${n}`));
      const ratio = (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05);
      assert.ok(ratio >= 4.5, `${theme}: the letters on person ${n} read at ${ratio.toFixed(2)}:1`);
    }
  }
});

test("the disc: its state, its colour, its label", async () => {
  const here = await shown({ name: "Iris", color: 2, others: ["Jonas"] });
  assert.equal(here.className, "pb-person here");
  assert.equal(here.textContent, "I");
  assert.equal(here.getAttribute("role"), "img");
  assert.equal(here.getAttribute("aria-label"), "Iris");
  assert.equal(here.title, "Iris");
  assert.match(here.getAttribute("style") ?? "", /--person:\s*var\(--person-2\)/);

  assert.equal((await shown({ name: "Kemi", state: "away" })).className, "pb-person away");
  assert.equal((await shown({ name: "Luca", state: "lost" })).className, "pb-person lost");
  assert.equal((await shown({ name: "Mira", small: true })).className, "pb-person here small");
  assert.equal((await shown({ name: "Mira", className: "mine" })).className, "pb-person here mine");
  const two = await shown({ name: "Jonas", others: ["Jill"] });
  assert.equal(two.textContent, "JO");
  assert.equal(two.className, "pb-person here two", "two letters are set smaller");
  assert.equal((await shown({ name: "Jonas", others: ["Jill"], small: true })).className, "pb-person here two small");

  const said = await shown({ name: "Luca", state: "lost", label: "Luca, not connected" });
  assert.equal(said.getAttribute("aria-label"), "Luca, not connected");
  assert.equal(said.title, "Luca, not connected");
});

test("the styles: filled in the person's colour, outlined elsewhere, dashed and grey once the connection is gone", () => {
  const rule = (selector: string) => {
    const m = css("theme/parts.css").match(new RegExp(`${selector.replace(".", "\\.")} \\{([^}]*)\\}`));
    assert.ok(m, `${selector} is styled`);
    return m[1];
  };
  const filled = rule(".pb-person"),
    away = rule(".pb-person.away"),
    lost = rule(".pb-person.lost"),
    small = rule(".pb-person.small"),
    two = rule(".pb-person.two"),
    smallTwo = rule(".pb-person.small.two");
  assert.match(filled, /background: var\(--person\)/);
  assert.match(filled, /color: var\(--text-on-person\)/);
  assert.match(filled, /border-radius: var\(--radius-round\)/);
  assert.match(away, /background: transparent/);
  assert.match(away, /color: var\(--person\)/);
  assert.match(away, /border: 1\.5px solid var\(--person\)/);
  assert.match(lost, /background: transparent/);
  assert.match(lost, /color: var\(--text-muted\)/);
  assert.match(lost, /border: 1\.5px dashed/);
  assert.match(small, /width: var\(--person-size-small\)/);
  assert.match(two, /font-size: var\(--person-font-small\)/);
  assert.match(smallTwo, /font-size: calc\(var\(--person-font-small\) - 1px\)/, "and smaller still in the small disc");
  assert.match(read("index.ts"), /PersonDisc/, "the kit exports it");
});
