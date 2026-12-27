// The help window shows formatting only: of a page's documentation it keeps the elements, attributes and addresses
// on its lists, and nothing else. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

const read = `(() => {
  const page = document.querySelector(".help-html");
  const all = [...page.querySelectorAll("*")];
  const comments = document.createTreeWalker(page, NodeFilter.SHOW_COMMENT);
  return {
    elements: [...new Set(all.map((e) => e.localName))].sort(),
    attributes: [...new Set(all.flatMap((e) => [...e.attributes].map((a) => a.name)))].sort(),
    classes: [...new Set(all.flatMap((e) => [...e.classList]))].sort(),
    comment: comments.nextNode() !== null,
    words: page.textContent.replace(/\\s+/g, " "),
    links: [...page.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href"), a.target, a.rel]),
    pictures: [...page.querySelectorAll("img")].map((i) => [i.alt, i.getAttribute("src")]),
  };
})()`;

test("the help window shows formatting only", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  const page = await openChromium("help-formatting");
  try {
    await page.navigate(await page.bundle("test/helpFormatting.page.ts"));
    await page.until('!!document.querySelector(".help-html")');
    const got = await page.ev<{
      elements: string[];
      attributes: string[];
      classes: string[];
      comment: boolean;
      words: string;
      links: [string, string | null, string, string][];
      pictures: [string, string | null][];
    }>(read);

    // text, headings, lists, tables, pictures, links and code stay
    assert.deepEqual(got.elements, [
      ...["a", "b", "caption", "code", "dd", "div", "dl", "dt", "em", "font", "h4", "img", "li", "ol", "p", "pre"],
      ...["sub", "sup", "table", "tbody", "td", "th", "thead", "tr", "ul"],
    ]);
    assert.deepEqual(got.attributes, [
      ...["align", "alt", "bgcolor", "border", "cellpadding", "class", "color", "colspan", "href", "rel", "src"],
      ...["start", "summary", "target", "valign", "width"],
    ]);
    assert.deepEqual(got.classes, ["admonition", "admonition-title"]);
    assert.equal(got.comment, false);
    assert.doesNotMatch(got.words, /marker/i);
    for (const words of ["a <tag> written as words", "words of an unknown element", "words of another"])
      assert.ok(got.words.includes(words), words);
    assert.ok(got.words.includes("words of a button"));

    const link = (words: string) => got.links.find(([w]) => w === words)?.[1];
    assert.equal(link("library"), "modelica://Modelica.Blocks");
    assert.equal(link("capital"), "Modelica://Modelica.Math");
    assert.equal(link("web"), "https://example.org/");
    assert.equal(link("plain web"), "http://example.org/");
    assert.equal(link("mail"), "mailto:lab@example.org");
    for (const words of ["other scheme", "relative", "part"]) assert.equal(link(words), null, words);
    for (const [words, , target, rel] of got.links) {
      assert.equal(target, "_blank", words);
      assert.equal(rel, "noopener noreferrer", words);
    }
    assert.deepEqual(got.pictures, [
      ["A picture", "modelica://Lab/Resources/picture.png"],
      ["A picture from the web", "https://example.org/picture.png"],
      ["A picture beside nothing", null],
    ]);

    // a toolkit's README goes the same way, its addresses made whole first
    assert.deepEqual(
      await page.ev(
        `((r) => [r.querySelector("a").href, r.querySelector("img").src, r.querySelector("marker-element")])(
          document.querySelector(".tk-readme"))`,
      ),
      [
        "https://github.com/lab/toolkit/blob/main/docs/guide.md",
        "https://github.com/lab/toolkit/raw/main/plot.png",
        null,
      ],
    );
  } finally {
    await page.close();
  }
});
