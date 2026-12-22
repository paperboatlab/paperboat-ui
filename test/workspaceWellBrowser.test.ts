// The bar's workspace well in headless Chromium, in every form the apps draw it: whichever parts of it are present, its
// first part is rounded on the left and its last on the right, with no app CSS. Then the two parts' looks and keys (with
// onFiles the glyph's key opens the menu and the name is Files), and a shared hub's page, whose menu has one entry. The
// Hub pill, one rounded button, is checked in each of its states too.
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

// the parts of the well in a form (the menu's key, then the well), their four corners in px, and the md radius
const probe = (id: string) => `(() => {
  const bar = document.querySelector("#form-${id}");
  const parts = [...bar.querySelectorAll(".ws-menu-key, .ws-well, .pb-hub-pill")];
  const px = (el, side) => parseFloat(getComputedStyle(el)["border" + side + "Radius"]);
  const md = document.createElement("i");
  md.style.borderRadius = "var(--radius-md)"; bar.append(md);
  const radius = parseFloat(getComputedStyle(md).borderTopLeftRadius); md.remove();
  const mark = bar.querySelector(".hub-mark");
  return {
    parts: parts.map((el) => ({ cls: el.className.split(" ")[0], radii: ["TopLeft", "TopRight", "BottomRight", "BottomLeft"].map((s) => px(el, s)) })),
    chevron: !!bar.querySelector(".chev"),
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
  ["hub-open", 2],
  ["shared", 2],
  ["shared-long", 2],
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
          // the menu's key and the name meet with a straight edge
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

test("the well's glyph is the hub's, not Malachite's mark, on a shared hub's page too", options, async () => {
  await open("light");
  for (const id of ["hub-files", "shared"]) {
    const f = await page.ev<Form>(probe(id));
    assert.equal(f.chevron, true, `${id}: the chevron beside the glyph`);
    const probeSvg = (name: "hub" | "mark-malachite") =>
      page.ev<boolean>(`(() => {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.innerHTML = ${JSON.stringify(ICONS[name][1])};
        return document.querySelector("#form-${id} .ws-menu-key .hub-mark").innerHTML === svg.innerHTML;
      })()`);
    assert.equal(await probeSvg("hub"), true, `${id}: the glyph is the registry's hub`);
    assert.equal(await probeSvg("mark-malachite"), false, `${id}: not the Malachite mark`);
  }
});

type Look = { color: string; background: string; shadow: string };
const look = (selector: string) =>
  page.ev<Look>(`(() => {
    const s = getComputedStyle(document.querySelector(${JSON.stringify(selector)}));
    return { color: s.color, background: s.backgroundColor, shadow: s.boxShadow };
  })()`);
const middle = (selector: string) =>
  page.ev<{ x: number; y: number }>(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
const pointAt = async (selector: string) => {
  const c = await middle(selector);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y, pointerType: "mouse" });
  await page.settle();
};

test(
  "open files press the name, an open menu rings the glyph's key; a shared hub's page looks the same",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await open(theme);
      const key = "#form-hub-files .ws-menu-key",
        name = "#form-hub-files .ws-well";
      const idle = { key: await look(key), name: await look(name) };
      const pressed = await look("#form-hub-open .ws-well");
      assert.notEqual(pressed.background, idle.name.background, `${theme}: open files fill the name's part`);
      assert.notEqual(pressed.color, idle.name.color, `${theme}: in the accent's text`);
      assert.equal(pressed.shadow, idle.name.shadow, `${theme}: with no ring round it`);
      assert.deepEqual(await look("#form-hub-open .ws-menu-key"), idle.key, `${theme}: the glyph's key as it was`);
      // the pointer over either part tints it
      await pointAt(name);
      assert.notEqual((await look(name)).background, idle.name.background, `${theme}: the name under the pointer`);
      await pointAt(key);
      assert.notEqual((await look(key)).background, idle.key.background, `${theme}: the key under the pointer`);
      // the menu open: the ring round its key, the chevron turned
      const c = await middle(key);
      await page.click(c.x, c.y);
      await page.until('!!document.querySelector("#form-hub-files [role=menu]")');
      await page.settle();
      assert.notEqual((await look(key)).shadow, idle.key.shadow, `${theme}: a ring while the menu is open`);
      assert.notEqual(
        await page.ev(`getComputedStyle(document.querySelector("${key} .chev")).transform`),
        "none",
        `${theme}: the chevron turned`,
      );
      await page.key("Escape");
      // a shared hub's page: the same two parts, to the colour (the pointer off both)
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 690, y: 890, pointerType: "mouse" });
      await page.settle();
      for (const part of [".ws-menu-key", ".ws-well"])
        assert.deepEqual(await look(`#form-shared ${part}`), await look(`#form-hub-files ${part}`), `${theme} ${part}`);
    }
  },
);

test("by keyboard: the key then the name; the menu follows its key and Escape returns there", options, async () => {
  await open("light");
  const active = () =>
    page.ev<string>(
      `[document.activeElement.closest("header")?.id, document.activeElement.className.split(" ")[0]].join(" ")`,
    );
  const menus = () => page.ev<number>('document.querySelectorAll("#form-hub-files [role=menu]").length');
  const focusKey = () => page.ev('document.querySelector("#form-hub-files .ws-menu-key").focus()');
  await focusKey();
  await page.key("Tab");
  assert.equal(await active(), "form-hub-files ws-well", "Tab from the glyph's key: the name");
  await page.ev("window.ran.length = 0");
  await page.key("Enter");
  await page.key(" ");
  assert.deepEqual(await page.ev("window.ran"), ["files", "files"], "Enter and Space on the name: Files");
  assert.equal(await menus(), 0, "and no menu");
  for (const press of ["Enter", " "]) {
    await focusKey();
    await page.key(press);
    assert.equal(await page.until('!!document.querySelector("#form-hub-files [role=menu]")'), true, `${press} opens`);
    await page.key("Tab");
    assert.equal(await active(), "form-hub-files menu-item", "Tab from the key goes into its menu");
    await page.key("Escape");
    await page.until('!document.querySelector("#form-hub-files [role=menu]")');
    assert.equal(await active(), "form-hub-files ws-menu-key", "Escape: back on the key");
  }
  assert.deepEqual(await page.ev("window.ran"), ["files", "files"], "the menu's key showed no files");
});

test("a shared hub's menu has one entry to pick under a greyed one, and the keyboard works it", options, async () => {
  await open("light");
  const menu = "#form-shared [role=menu]";
  const active = () => page.ev<string>("document.activeElement.textContent || document.activeElement.className");
  const openByKey = async () => {
    await page.ev('document.querySelector("#form-shared .ws-menu-key").focus()');
    await page.key("Enter");
    assert.equal(await page.until(`!!document.querySelector("${menu}")`), true, "Enter on the key opens it");
  };
  await page.ev("window.ran.length = 0");
  await openByKey();
  assert.deepEqual(
    await page.ev(`[...document.querySelectorAll('${menu} [role^=menuitem]')].map((i) => i.textContent)`),
    ["Reveal in file manageron the host", "Sign out of shared hub"],
  );
  await page.key("Tab");
  for (const arrow of ["ArrowDown", "ArrowUp"]) {
    await page.key(arrow);
    assert.equal(await active(), "Sign out of shared hub", `${arrow} stays on the one entry`);
  }
  await page.key("Escape");
  await page.until(`!document.querySelector("${menu}")`);
  assert.equal(await active(), "ws-menu-key", "Escape: back on the key");
  await openByKey();
  await page.key("Tab");
  await page.key("ArrowDown");
  await page.key("Enter");
  await page.until(`!document.querySelector("${menu}")`);
  assert.deepEqual(await page.ev("window.ran"), ["signOut"]);
  assert.equal(await active(), "ws-menu-key", "after the pick too");
});

test(
  "a long hub name ends in an ellipsis in the name and in the menu's head; the key stays whole",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await open(theme);
      const c = await middle("#form-shared-long .ws-menu-key");
      await page.click(c.x, c.y);
      await page.until('!!document.querySelector("#form-shared-long [role=menu]")');
      await page.settle();
      const m = await page.ev<{
        name: boolean;
        head: boolean;
        menu: number;
        headPast: boolean;
        key: number;
        shortKey: number;
        well: number;
      }>(`(() => {
      const form = document.querySelector("#form-shared-long");
      const cut = (el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === "ellipsis";
      const menu = form.querySelector("[role=menu]"), head = menu.querySelector(".menu-head > span");
      const width = (el) => el.getBoundingClientRect().width;
      return {
        name: cut(form.querySelector(".nm")), head: cut(head), menu: width(menu),
        headPast: head.getBoundingClientRect().right > menu.getBoundingClientRect().right,
        key: width(form.querySelector(".ws-menu-key")),
        shortKey: width(document.querySelector("#form-shared .ws-menu-key")),
        well: width(form.querySelector(".ws-well")),
      };
    })()`);
      assert.equal(m.name, true, `${theme}: the name is cut`);
      assert.equal(m.head, true, `${theme}: and the head`);
      assert.equal(m.headPast, false, `${theme}: inside the menu`);
      assert.ok(m.menu <= 312.5, `${theme}: the menu keeps its width (${m.menu})`);
      assert.equal(m.key, m.shortKey, `${theme}: the key is whole`);
      assert.ok(m.well <= 280.5, `${theme}: the name keeps the well's width (${m.well})`);
      await page.key("Escape");
    }
  },
);

test("a menu whose key is near the window's right end stays inside the window", options, async () => {
  for (const id of ["shared", "hub-alone"]) {
    await open("light");
    const key = `#form-${id} ${id === "shared" ? ".ws-menu-key" : ".ws-well"}`,
      menu = `#form-${id} [role=menu]`;
    await page.ev(`document.querySelector("#form-${id}").style.justifyContent = "flex-end"`);
    const c = await middle(key);
    await page.click(c.x, c.y);
    await page.until(`!!document.querySelector("${menu}")`);
    await page.settle();
    const m = await page.ev<{ left: number; right: number; key: number }>(`(() => {
      const r = document.querySelector("${menu}").getBoundingClientRect();
      return { left: r.left, right: r.right, key: document.querySelector("${key}").getBoundingClientRect().left };
    })()`);
    assert.ok(m.key + 312 > 700, `${id}: under its key it would pass the edge (${m.key})`);
    assert.ok(m.right <= 700 - 8 + 0.5 && m.left >= 8, `${id}: it is inside the window (${m.left}, ${m.right})`);
  }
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
