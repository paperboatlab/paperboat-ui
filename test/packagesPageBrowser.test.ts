// The Packages page in headless Chromium: a hub's name longer than the row or the head has room for gives way with an
// ellipsis (its whole name in the title); the package name keeps room and nothing leaves the row, the list or the head.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("packages-page", { width: 900, height: 760 });
  url = await page.bundle("test/packagesPage.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

type Geometry = {
  list: { scroll: number; client: number };
  row: { right: number; endRight: number; endLeft: number; nameWidth: number; nameClipped: boolean; end: string };
  end: { cut: boolean; ellipsis: string; title: string };
};

const rowProbe = (name: string) => `(() => {
  const list = document.querySelector("#list");
  const row = list.querySelector('.pp-row[data-package="${name}"]');
  const box = row.getBoundingClientRect(), end = row.querySelector(".pp-end"), b = row.querySelector(".pp-row-name b");
  const text = end.lastElementChild;
  return {
    list: { scroll: list.scrollWidth, client: list.clientWidth },
    row: {
      right: box.right - parseFloat(getComputedStyle(row).paddingRight) - 1,
      endRight: end.getBoundingClientRect().right,
      endLeft: end.getBoundingClientRect().left,
      nameWidth: b.getBoundingClientRect().width,
      nameClipped: b.scrollWidth > b.clientWidth,
      end: end.textContent,
    },
    end: { cut: text.scrollWidth > text.clientWidth, ellipsis: getComputedStyle(text).textOverflow, title: end.title },
  };
})()`;

test(
  "a hub's long name at the end of a row gives way: the package name keeps room, nothing leaves the row or the list",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await page.resize(900, 760);
      await page.navigate(`${url}?theme=${theme}`);
      await page.until('!!document.querySelector(".pp-row[data-package=mytools]")');
      await page.ev("document.fonts.ready.then(() => true)");

      const g = await page.ev<Geometry>(rowProbe("mytools"));
      assert.ok(
        g.list.scroll <= g.list.client,
        `${theme}: the list does not scroll sideways (${g.list.scroll} > ${g.list.client})`,
      );
      assert.ok(
        g.row.endRight <= g.row.right + 0.5,
        `${theme}: the end stays in the row (${g.row.endRight} > ${g.row.right})`,
      );
      assert.ok(g.row.nameWidth >= 60, `${theme}: the package name keeps room (${g.row.nameWidth}px)`);
      assert.equal(g.row.nameClipped, false, `${theme}: "mytools" is shown whole`);
      assert.equal(g.end.cut, true, `${theme}: the hub's name is cut`);
      assert.equal(g.end.ellipsis, "ellipsis", `${theme}: with an ellipsis`);
      assert.ok(
        g.end.title.includes("Thermal systems laboratory pump characterisation campaign"),
        `${theme}: the whole name is in the title`,
      );

      // a short name is not touched
      const s = await page.ev<Geometry>(rowProbe("shorttools"));
      assert.equal(s.end.cut, false, `${theme}: a short hub name is shown whole`);
      assert.equal(s.row.end, "Pump study");
    }
  },
);

test(
  "the From hub badge with a long name stays in the head, ends in an ellipsis, and keeps the whole name in its title",
  options,
  async () => {
    for (const [head, long] of [
      ["#head", true],
      ["#head-short", false],
    ] as const) {
      await page.resize(900, 760);
      await page.navigate(`${url}?theme=light`);
      await page.until(`!!document.querySelector("${head} .pp-badge")`);
      await page.ev("document.fonts.ready.then(() => true)");
      const m = await page.ev<{
        headScroll: number;
        headClient: number;
        badgeRight: number;
        tagsRight: number;
        keysLeft: number;
        cut: boolean;
        ellipsis: string;
        title: string;
        text: string;
      }>(`(() => {
      const root = document.querySelector("${head}");
      const h = root.querySelector(".pp-head"), badge = root.querySelector(".pp-badge"), tags = root.querySelector(".pp-tags");
      const keys = root.querySelector(".pp-keys"), text = badge.lastElementChild;
      return {
        headScroll: h.scrollWidth, headClient: h.clientWidth,
        badgeRight: badge.getBoundingClientRect().right, tagsRight: tags.getBoundingClientRect().right,
        keysLeft: keys.getBoundingClientRect().left,
        cut: text.scrollWidth > text.clientWidth, ellipsis: getComputedStyle(text).textOverflow,
        title: badge.title, text: badge.textContent,
      };
    })()`);
      assert.ok(
        m.headScroll <= m.headClient,
        `${head}: the head does not overflow (${m.headScroll} > ${m.headClient})`,
      );
      assert.ok(
        m.badgeRight <= m.tagsRight + 0.5,
        `${head}: the badge stays in the head's text (${m.badgeRight} > ${m.tagsRight})`,
      );
      assert.ok(
        m.badgeRight <= m.keysLeft + 0.5,
        `${head}: and does not run under the keys (${m.badgeRight} > ${m.keysLeft})`,
      );
      assert.equal(m.cut, long, `${head}: cut only when it does not fit`);
      if (long) {
        assert.equal(m.ellipsis, "ellipsis", `${head}: with an ellipsis`);
        assert.ok(
          m.title.includes("Thermal systems laboratory pump characterisation campaign"),
          `${head}: the whole name is in the title`,
        );
      }
    }
  },
);
