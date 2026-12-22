// The bar's workspace well in headless Chromium, in every form the apps draw it: whichever parts of it are present, its
// first part is rounded on the left and its last on the right, with no app CSS. The shared session's form (a hub with
// both onFiles and onHubFiles: the Files key is left out, the hub's glyph and name are one control) used to keep the
// split well's square left end. The Hub pill, one rounded button, is checked in each of its states too.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ICONS } from "../src/icons/iconSet.ts";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("workspace-well", { width: 700, height: 900 });
  url = await page.bundle("test/workspaceWell.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

type Part = { cls: string; radii: [number, number, number, number] }; // top-left, top-right, bottom-right, bottom-left
type Form = { parts: Part[]; chevron: boolean; glyph: string | null; md: number };

// the parts of the well in a form (the Files key, then the well), their four corners in px, and the md radius
const probe = (id: string) => `(() => {
  const bar = document.querySelector("#form-${id}");
  const parts = [...bar.querySelectorAll(".ws-files, .ws-well, .pb-hub-pill")];
  const px = (el, side) => parseFloat(getComputedStyle(el)["border" + side + "Radius"]);
  const md = document.createElement("i");
  md.style.borderRadius = "var(--radius-md)"; bar.append(md);
  const radius = parseFloat(getComputedStyle(md).borderTopLeftRadius); md.remove();
  const mark = bar.querySelector(".ws-well .hub-mark");
  return {
    parts: parts.map((el) => ({ cls: el.className.split(" ")[0], radii: ["TopLeft", "TopRight", "BottomRight", "BottomLeft"].map((s) => px(el, s)) })),
    chevron: !!bar.querySelector(".ws-well .chev"),
    glyph: mark ? mark.innerHTML : null,
    md: radius,
  };
})()`;

async function open(theme: string) {
  await page.resize(700, 900);
  await page.navigate(`${url}?theme=${theme}`);
  await page.until('!!document.querySelector("#form-shared .ws-well")');
  await page.ev("document.fonts.ready.then(() => true)");
}

const WELLS: [string, number][] = [
  ["alone", 1],
  ["hub-alone", 1],
  ["folder-files", 2],
  ["hub-files", 2],
  ["shared", 1],
];

test(
  "whichever parts of the well are present, the first is rounded on the left and the last on the right",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await open(theme);
      for (const [id, count] of WELLS) {
        const f = await page.ev<Form>(probe(id));
        assert.equal(f.parts.length, count, `${theme} ${id}: ${count} part(s)`);
        assert.ok(f.md > 0, "the kit's medium radius is set");
        const first = f.parts[0].radii,
          last = f.parts[f.parts.length - 1].radii;
        assert.deepEqual(
          [first[0], first[3]],
          [f.md, f.md],
          `${theme} ${id}: the first part is rounded on the left (${first})`,
        );
        assert.deepEqual(
          [last[1], last[2]],
          [f.md, f.md],
          `${theme} ${id}: the last part is rounded on the right (${last})`,
        );
        if (count === 2) {
          // the Files key and the well meet with a straight edge
          assert.deepEqual(
            [f.parts[0].radii[1], f.parts[0].radii[2]],
            [0, 0],
            `${theme} ${id}: the key is straight on its right`,
          );
          assert.deepEqual(
            [f.parts[1].radii[0], f.parts[1].radii[3]],
            [0, 0],
            `${theme} ${id}: the well is straight on its left`,
          );
        }
      }
    }
  },
);

test("the shared session's well is one control with the hub glyph, not Malachite's mark", options, async () => {
  await open("light");
  const f = await page.ev<Form>(probe("shared"));
  assert.equal(f.parts.length, 1, "no Files key: one part");
  assert.equal(f.chevron, false, "and no chevron: it opens the files, not a menu");
  const probeSvg = (name: "hub" | "mark-malachite") => {
    return page.ev<boolean>(`(() => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.innerHTML = ${JSON.stringify(ICONS[name][1])};
      return document.querySelector("#form-shared .ws-well .hub-mark").innerHTML === svg.innerHTML;
    })()`);
  };
  assert.equal(await probeSvg("hub"), true, "the glyph is the registry's hub");
  assert.equal(await probeSvg("mark-malachite"), false, "not the Malachite mark");
});

test("the Hub pill is rounded at all four corners in each of its states", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(theme);
    for (const id of ["pill-connect", "pill-local", "pill-missing", "pill-remote"]) {
      const f = await page.ev<Form>(probe(id));
      assert.equal(f.parts.length, 1, `${id}: one button`);
      for (const r of f.parts[0].radii)
        assert.ok(r >= 14, `${theme} ${id}: round at every corner (${f.parts[0].radii})`);
    }
  }
});

test("the hub glyph is ink, black in light and white in dark, in the well and in the Hub pill", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(theme);
    // the kit's ink (--text) and the glyph's own colour, per form
    const m = await page.ev<{ ink: string; wells: [string, string][]; pills: [string, string][] }>(`(() => {
      const ink = document.createElement("i");
      ink.style.color = "var(--text)";
      document.body.append(ink);
      const colour = getComputedStyle(ink).color;
      ink.remove();
      const glyph = (id, sel) => [id, getComputedStyle(document.querySelector("#form-" + id + " " + sel)).color];
      return {
        ink: colour,
        wells: ["hub-alone", "hub-files", "shared"].map((id) => glyph(id, ".hub-mark")),
        pills: ["pill-connect", "pill-local", "pill-missing", "pill-remote"].map((id) => glyph(id, ".pb-hub-pill-icon")),
      };
    })()`);
    for (const [id, colour] of [...m.wells, ...m.pills])
      assert.equal(colour, m.ink, `${theme} ${id}: the glyph is ink`);
    const [r, g, b] = m.ink.match(/\d+/g)!.map(Number);
    assert.ok(theme === "light" ? Math.max(r, g, b) < 60 : Math.min(r, g, b) > 200, `${theme}: the ink is ${m.ink}`);
  }
});

// the colour of the kit's ink and muted text, and of each icon in `scope`'s rows, as [class, colour] pairs
const iconColours = (scope: string, rows: string) => `(() => {
  const colour = (v) => { const i = document.createElement("i"); i.style.color = "var(" + v + ")"; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
  return {
    ink: colour("--text"), muted: colour("--text-muted"),
    rows: [...document.querySelectorAll(${JSON.stringify(scope)})].map((row) => ({
      name: row.querySelector("b, .pb-hub-peek-name")?.textContent ?? row.textContent,
      icons: [...row.querySelectorAll(${JSON.stringify(rows)})].map((svg) => [svg.getAttribute("class"), getComputedStyle(svg).color]),
    })),
  };
})()`;
type IconColours = { ink: string; muted: string; rows: { name: string; icons: [string, string][] }[] };

test(
  "the hub glyph is ink in the Connect to a hub rows and the Open asks dialog; the rows' other icons stay muted",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      for (const show of ["connect", "ask"]) {
        await page.resize(700, 900);
        await page.navigate(`${url}?theme=${theme}&show=${show}`);
        await page.until('!!document.querySelector(".hub-pick")');
        await page.ev("document.fonts.ready.then(() => true)");
        const m = await page.ev<IconColours>(iconColours(".hub-pick", "svg"));
        let hubs = 0;
        for (const row of m.rows)
          for (const [cls, colour] of row.icons) {
            const hub = cls.split(" ").includes("hub-mark");
            hubs += hub ? 1 : 0;
            assert.equal(
              colour,
              hub ? m.ink : m.muted,
              `${theme} ${show} "${row.name}": ${cls} is ${hub ? "ink" : "muted"}`,
            );
          }
        assert.equal(hubs, show === "connect" ? 2 : 1, `${theme} ${show}: the hub glyphs of the rows`);
      }
    }
  },
);

test("the hub glyph on each row of the Hub pill's peek is ink, as the pill's own", options, async () => {
  for (const theme of ["light", "dark"]) {
    await page.resize(700, 900);
    await page.navigate(`${url}?theme=${theme}`);
    await page.until('!!document.querySelector("#form-pill-peek .pb-hub-pill")');
    const box = await page.ev<{ x: number; y: number }>(`(() => {
      const r = document.querySelector("#form-pill-peek .pb-hub-pill").getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
    assert.equal(await page.until('!!document.querySelector("#form-pill-peek .pb-hub-peek-row")'), true, "hover opens");
    const p = await page.ev<IconColours>(iconColours("#form-pill-peek .pb-hub-peek-row", "svg"));
    assert.equal(p.rows.length, 2, `${theme}: two recent hubs`);
    for (const row of p.rows)
      assert.deepEqual(
        row.icons.map(([, colour]) => colour),
        [p.ink],
        `${theme} peek "${row.name}": the glyph is ink`,
      );
  }
});

const LONG_PROBLEM =
  "hub.toml isn't valid TOML (expected a key at line 3, column 14, found a string): fix it, then change its settings";

test(
  "a long problem ends in an ellipsis in the Connect to a hub row: the hub's name keeps its room, at 1000 and 480 px",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      for (const width of [1000, 480]) {
        await page.resize(width, 900);
        await page.navigate(`${url}?theme=${theme}&show=trouble`);
        await page.until('!!document.querySelector(".hub-pick")');
        await page.ev("document.fonts.ready.then(() => true)");
        const rows = await page.ev<
          {
            name: string;
            nameWidth: number;
            nameCut: boolean;
            factWidth: number;
            factCut: boolean;
            ellipsis: string;
            factRight: number;
            rowRight: number;
            title: string;
            fact: string;
          }[]
        >(`[...document.querySelectorAll(".hub-pick")].slice(0, 2).map((row) => {
          const b = row.querySelector(".hub-pick-text b"), em = row.querySelector("em"), box = row.getBoundingClientRect();
          return {
            name: b.textContent, nameWidth: b.getBoundingClientRect().width, nameCut: b.scrollWidth > b.clientWidth,
            factWidth: em.getBoundingClientRect().width, factCut: em.scrollWidth > em.clientWidth,
            ellipsis: getComputedStyle(em).textOverflow, factRight: em.getBoundingClientRect().right,
            rowRight: box.right - parseFloat(getComputedStyle(row).paddingRight) - 1,
            title: row.title, fact: em.textContent,
          };
        })`);
        const [bad, good] = rows;
        const at = `${theme} ${width}px`;
        assert.equal(bad.name, "long-rig");
        assert.equal(bad.fact, LONG_PROBLEM);
        assert.ok(bad.nameWidth >= 50, `${at}: the name keeps its room (${bad.nameWidth}px)`);
        assert.equal(bad.nameCut, false, `${at}: "long-rig" is shown whole`);
        assert.equal(bad.factCut, true, `${at}: the problem is cut`);
        assert.equal(bad.ellipsis, "ellipsis", `${at}: with an ellipsis`);
        assert.ok(bad.factRight <= bad.rowRight + 0.5, `${at}: and stays in the row`);
        assert.ok(bad.title.includes(LONG_PROBLEM), `${at}: the whole problem is in the row's title`);
        // a short fact is not capped: the good hub's "3 flows · 2 stations" is whole, and its name too
        assert.equal(good.factCut, false, `${at}: a short fact is shown whole`);
        assert.equal(good.nameCut, false);
      }
    }
  },
);

test("in the well a long problem gives way before the hub's name does", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(theme);
    const w = await page.ev<{
      nameWidth: number;
      nameCut: boolean;
      statusCut: boolean;
      ellipsis: string;
      title: string;
      well: number;
    }>(`(() => {
      const well = document.querySelector("#form-trouble .ws-well");
      const nm = well.querySelector(".nm"), st = well.querySelector(".st");
      return {
        nameWidth: nm.getBoundingClientRect().width, nameCut: nm.scrollWidth > nm.clientWidth,
        statusCut: st.scrollWidth > st.clientWidth, ellipsis: getComputedStyle(st).textOverflow,
        title: st.title, well: well.getBoundingClientRect().width,
      };
    })()`);
    assert.equal(w.nameCut, false, `${theme}: "long-rig" is shown whole (${w.nameWidth}px)`);
    assert.equal(w.statusCut, true, `${theme}: the problem is cut`);
    assert.equal(w.ellipsis, "ellipsis");
    assert.equal(w.title, LONG_PROBLEM, `${theme}: the whole problem is the status's title`);
    assert.ok(w.well <= 280.5, `${theme}: the well keeps its width (${w.well}px)`);
  }
});
