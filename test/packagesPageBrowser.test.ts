// The Packages page in headless Chromium, at the Launcher's narrow widths: a hub's name longer than the row or the head
// has room for gives way with an ellipsis (its whole name in the title); the package name keeps room and nothing leaves
// the row, the list or the head. A short name is not cut when both fit, a row whose end the app supplies is not
// changed, and a "Comes with <app>" badge always encloses its text.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
const SHIFT = 8; // Chromium's own modifier bit
const WHOLE = "Thermal systems laboratory pump characterisation campaign";

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("packages-page", { width: 900, height: 760 });
  url = await page.bundle("test/packagesPage.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

async function open(theme = "light") {
  await page.resize(900, 760);
  await page.navigate(`${url}?theme=${theme}`);
  await page.until('!!document.querySelector(".pp-row[data-package=mytools]")');
  await page.ev("document.fonts.ready.then(() => true)");
}

type Geometry = {
  list: { scroll: number; client: number };
  row: { inner: number; endRight: number; nameWidth: number; nameClipped: boolean; end: string; endText: number };
  end: { cut: boolean; ellipsis: string; title: string };
  glyph: { width: number; height: number; colour: string; endColour: string } | null;
};

// a row of the list `#id`: whether it fits, what its end and its name did
const rowProbe = (id: string, name: string) => `(() => {
  const list = document.querySelector("#${id}");
  const row = list.querySelector('.pp-row[data-package="${name}"]');
  const box = row.getBoundingClientRect(), end = row.querySelector(".pp-end"), b = row.querySelector(".pp-row-name b");
  const text = end.querySelector(".pp-end-text") ?? end, svg = end.querySelector("svg.pb-icon");
  return {
    list: { scroll: list.scrollWidth, client: list.clientWidth },
    row: {
      inner: box.right - parseFloat(getComputedStyle(row).paddingRight) - 1,
      endRight: end.getBoundingClientRect().right,
      nameWidth: b.getBoundingClientRect().width,
      nameClipped: b.scrollWidth > b.clientWidth,
      end: end.textContent,
      endText: text.clientWidth,
    },
    end: { cut: text.scrollWidth > text.clientWidth, ellipsis: getComputedStyle(text).textOverflow, title: end.title },
    glyph: svg && { width: svg.getBoundingClientRect().width, height: svg.getBoundingClientRect().height,
      colour: getComputedStyle(svg).color, endColour: getComputedStyle(end).color },
  };
})()`;

test(
  "a hub's long name at the end of a row gives way: the package name keeps room, nothing leaves the row or the list",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await open(theme);

      const g = await page.ev<Geometry>(rowProbe("list", "mytools"));
      assert.ok(
        g.list.scroll <= g.list.client,
        `${theme}: the list does not scroll sideways (${g.list.scroll} > ${g.list.client})`,
      );
      assert.ok(
        g.row.endRight <= g.row.inner + 0.5,
        `${theme}: the end stays in the row (${g.row.endRight} > ${g.row.inner})`,
      );
      assert.ok(g.row.nameWidth >= 60, `${theme}: the package name keeps room (${g.row.nameWidth}px)`);
      assert.equal(g.row.nameClipped, false, `${theme}: "mytools" is shown whole`);
      assert.equal(g.end.cut, true, `${theme}: the hub's name is cut`);
      assert.equal(g.end.ellipsis, "ellipsis", `${theme}: with an ellipsis`);
      assert.ok(g.end.title.includes(WHOLE), `${theme}: the whole name is in the title`);
      // the glyph is drawn at the size the code says (the kit's 16 px) and in the text's colour
      assert.deepEqual([g.glyph?.width, g.glyph?.height], [16, 16], `${theme}: the glyph is 16 px`);
      assert.equal(g.glyph?.colour, g.glyph?.endColour, `${theme}: in ink: the end's own colour`);

      // a short name is not touched
      const s = await page.ev<Geometry>(rowProbe("list", "shorttools"));
      assert.equal(s.end.cut, false, `${theme}: a short hub name is shown whole`);
      assert.equal(s.row.end, "Pump study");
    }
  },
);

test(
  "a short package name and a short hub name that both fit a 300 px list are both shown whole",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await open(theme);
      const g = await page.ev<Geometry>(rowProbe("list-300", "tools-d"));
      assert.equal(g.row.end, "Pump study");
      assert.equal(g.end.cut, false, `${theme}: the hub's name is not cut (${g.row.endText}px)`);
      assert.equal(g.row.nameClipped, false, `${theme}: the package name is not cut`);
      assert.ok(g.row.endRight <= g.row.inner + 0.5, `${theme}: the end stays in the row`);
      assert.ok(g.list.scroll <= g.list.client, `${theme}: the list does not scroll sideways`);
    }
  },
);

// paperboat-ui#522
test("the line under the name gives way before the end of the row does", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(theme);
    for (const [name, end] of [
      ["notes-kit", "with Malachite"],
      ["pump-tools", "Pump study 2026"],
    ]) {
      const g = await page.ev<Geometry & { lineCut: boolean; apart: number }>(`(() => {
        const row = document.querySelector('#list-sub .pp-row[data-package="${name}"]'), line = row.querySelector("small");
        return Object.assign(${rowProbe("list-sub", name)}, { lineCut: line.scrollWidth > line.clientWidth,
          apart: row.querySelector(".pp-end").getBoundingClientRect().left - line.getBoundingClientRect().right });
      })()`);
      assert.equal(g.row.end, end);
      assert.equal(g.end.cut, false, `${theme}: "${end}" is shown whole`);
      assert.equal(g.row.nameClipped, false, `${theme}: so is ${name}`);
      assert.equal(g.lineCut, true, `${theme}: the line under it is cut`);
      assert.ok(Math.abs(g.apart - 10) < 0.5, `${theme}: it takes all that is left (${g.apart} px from the end)`);
      assert.ok(g.row.endRight <= g.row.inner + 0.5, `${theme}: the end stays in the row`);
    }
    // however short the name and long the hub's, the version can be read: it ends before the line's ellipsis
    const version = await page.ev<{ right: number; room: number }>(`(() => {
      const line = document.querySelector('#list-sub .pp-row[data-package="fem"] small'), range = document.createRange();
      range.setStart(line.firstChild, 0); range.setEnd(line.firstChild, "0.3.0".length);
      const text = range.getBoundingClientRect();
      return { right: text.right, room: line.getBoundingClientRect().right - text.width / 5 };
    })()`);
    assert.ok(version.right <= version.room, `${theme}: the version is whole (${version.right} > ${version.room})`);
  }
});

test(
  "both names long: both end in an ellipsis, each keeps room, nothing leaves the row or the list",
  options,
  async () => {
    await open();
    const g = await page.ev<Geometry>(rowProbe("list-both", "thermal-systems-pump-characterisation-presets"));
    assert.ok(
      g.list.scroll <= g.list.client,
      `the list does not scroll sideways (${g.list.scroll} > ${g.list.client})`,
    );
    assert.ok(g.row.endRight <= g.row.inner + 0.5, `the end stays in the row (${g.row.endRight} > ${g.row.inner})`);
    assert.equal(g.row.nameClipped, true, "the package name is cut");
    assert.ok(g.row.nameWidth >= 80, `the package name keeps room (${g.row.nameWidth}px)`);
    assert.equal(g.end.cut, true, "the hub's name is cut");
    assert.ok(g.row.endText >= 50, `the hub's name keeps room (${g.row.endText}px)`);
    assert.ok(g.end.title.includes(WHOLE), "the whole hub name is in the title");
  },
);

test(
  "a hub package that Malachite also pins, and one with an update, stay in their rows and keep their ends",
  options,
  async () => {
    await open();
    const pinned = await page.ev<Geometry & { tile: boolean; hubEnd: boolean }>(`(() => {
    const row = document.querySelector('#list-both .pp-row[data-package="pinned-hub"]');
    return Object.assign(${rowProbe("list-both", "pinned-hub")}, {
      tile: !!row.querySelector(".pp-end.app img"), hubEnd: !!row.querySelector(".pp-end.hub"),
    });
  })()`);
    assert.equal(pinned.tile, true, "pinned by Malachite: the row shows its tile");
    assert.equal(pinned.hubEnd, false, "and not the hub");
    assert.ok(pinned.row.endRight <= pinned.row.inner + 0.5, "the end stays in the row");
    assert.ok(pinned.list.scroll <= pinned.list.client, "the list does not scroll sideways");

    const updating = await page.ev<Geometry & { arrow: boolean }>(`(() => {
    const row = document.querySelector('#list-both .pp-row[data-package="updating"]');
    return Object.assign(${rowProbe("list-both", "updating")}, { arrow: row.textContent.includes("→") });
  })()`);
    assert.equal(updating.arrow, false, "with an update: the row still shows the hub, not the arrow");
    assert.equal(updating.end.cut, true, "its long hub name is cut");
    assert.ok(updating.row.endRight <= updating.row.inner + 0.5, "the end stays in the row");
  },
);

test(
  "a row whose end the app supplies (an Install key) is not changed: nothing leaves a 240 px list",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await open(theme);
      const m = await page.ev<{
        scroll: number;
        client: number;
        rows: { key: number; row: number; name: number }[];
      }>(`(() => {
      const list = document.querySelector("#list-240-key");
      return {
        scroll: list.scrollWidth, client: list.clientWidth,
        rows: [...list.querySelectorAll(".pp-row")].map((row) => ({
          key: row.querySelector(".key").getBoundingClientRect().right,
          row: row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight) - 1,
          name: row.querySelector(".pp-row-name b").getBoundingClientRect().width,
        })),
      };
    })()`);
      assert.ok(m.scroll <= m.client, `${theme}: the list does not scroll sideways (${m.scroll} > ${m.client})`);
      for (const r of m.rows) {
        assert.ok(r.key <= r.row + 0.5, `${theme}: the key stays in its row (${r.key} > ${r.row})`);
        assert.ok(r.name >= 60, `${theme}: the name keeps room (${r.name}px)`);
      }
    }
  },
);

// a head's hint up, as the keyboard brings it: the focus goes on and comes back, then the hint's rest passes
const hintOf = async (head: string) => {
  const pop = `document.querySelector("${head} .pb-name-tags-pop")`;
  await page.ev(`document.querySelector("${head} .pb-name-tags-name").focus()`);
  await page.key("Tab");
  await page.key("Tab", SHIFT);
  assert.ok(
    await page.until(
      `getComputedStyle(${pop}).visibility === "visible" && getComputedStyle(${pop}).display === "flex"`,
    ),
    head,
  );
};

test(
  "a head's name hint: hidden, then over the page on keyboard focus, where a long hub name ends in an ellipsis",
  options,
  async () => {
    for (const [head, long] of [
      ["#head", true],
      ["#head-short", false],
    ] as const) {
      await open();
      const pop = `document.querySelector("${head} .pb-name-tags-pop")`;
      const probe = `(() => {
      const h = document.querySelector("${head} .pp-head"), r = h.getBoundingClientRect();
      return { display: getComputedStyle(${pop}).display, height: r.height, scroll: h.scrollWidth, client: h.clientWidth };
    })()`;
      type Head = { display: string; height: number; scroll: number; client: number };
      const before = await page.ev<Head>(probe);
      assert.equal(before.display, "none", `${head}: the tags are not in view`);
      assert.ok(before.scroll <= before.client, `${head}: and take no room (${before.scroll} > ${before.client})`);
      await hintOf(head);
      const shown = await page.ev<Head>(probe);
      assert.equal(shown.height, before.height, `${head}: the hint moves nothing`);
      const badge = await page.ev<{ inside: boolean; cut: boolean; ellipsis: string; title: string }>(`(() => {
      const p = ${pop}, b = p.querySelector(".pp-badge"), text = b.lastElementChild;
      return {
        inside: b.getBoundingClientRect().right <= p.getBoundingClientRect().right + 0.5,
        cut: text.scrollWidth > text.clientWidth, ellipsis: getComputedStyle(text).textOverflow, title: b.title,
      };
    })()`);
      assert.ok(badge.inside, `${head}: the badge stays in the hint`);
      assert.equal(badge.cut, long, `${head}: cut only when it does not fit`);
      if (long) {
        assert.equal(badge.ellipsis, "ellipsis", `${head}: with an ellipsis`);
        assert.ok(badge.title.includes(WHOLE), `${head}: the whole name is in the title`);
      }
      await page.key("Escape");
      assert.equal(await page.ev(`getComputedStyle(${pop}).display`), "none", `${head}: Esc puts it away`);
    }
  },
);

test("a Comes with <app> badge encloses its text at every head width, with a long app label too", options, async () => {
  await open();
  for (const width of [420, 360, 300, 260]) {
    for (const kind of ["comes", "comes-long"]) {
      const id = `${kind}-${width}`;
      await hintOf(`#${id}`);
      const m = await page.ev<{
        scroll: number;
        client: number;
        textRight: number;
        innerRight: number;
        text: string;
      }>(`(() => {
        const badge = document.querySelector("#${id} .pp-badge");
        const range = document.createRange();
        range.selectNodeContents(badge);
        const text = [...range.getClientRects()].reduce((r, c) => Math.max(r, c.right), 0);
        const box = badge.getBoundingClientRect();
        return {
          scroll: badge.scrollWidth, client: badge.clientWidth, textRight: text,
          innerRight: box.right - parseFloat(getComputedStyle(badge).borderRightWidth) - parseFloat(getComputedStyle(badge).paddingRight),
          text: badge.textContent,
        };
      })()`);
      assert.match(m.text, /^Comes with /);
      assert.ok(m.scroll <= m.client + 1, `${id}: the badge encloses its content (${m.scroll} > ${m.client})`);
      assert.ok(
        m.textRight <= m.innerRight + 0.5,
        `${id}: its text ends inside the border (${m.textRight} > ${m.innerRight})`,
      );
    }
  }
});
