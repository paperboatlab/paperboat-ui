// Browser layout and overflow verification in headless Chromium for HubOverview and HubButton.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("hub-overview", { width: 1024, height: 760 });
  url = await page.bundle("test/hubOverview.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

test(
  "HubOverview stacks cleanly below 600px with zero horizontal overflow in light and dark themes",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await page.resize(1024, 760);
      await page.navigate(`${url}?theme=${theme}`);
      await page.until('!!document.querySelector(".pb-hub-overview")');
      await page.ev("document.fonts.ready.then(() => true)");

      const wide = await page.ev<{ cols: number; overflow: boolean }>(`(() => {
      const ov = document.querySelector(".pb-hub-overview");
      const cards = [...ov.querySelectorAll(".pb-hub-file-types, .pb-hub-recent")].map((el) => el.getBoundingClientRect());
      return {
        cols: cards[0].top === cards[1].top ? 2 : 1,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    })()`);
      assert.equal(wide.cols, 2, `${theme} 1024px: 2-column grid`);
      assert.equal(wide.overflow, false, `${theme} 1024px: no horizontal overflow`);

      for (const width of [480, 320]) {
        await page.resize(width, 760);
        await page.settle();
        const narrow = await page.ev<{ cols: number; docOverflow: boolean; rowOverflows: number }>(`(() => {
        const ov = document.querySelector(".pb-hub-overview");
        const cards = [...ov.querySelectorAll(".pb-hub-file-types, .pb-hub-recent")].map((el) => el.getBoundingClientRect());
        const rows = [...document.querySelectorAll(".pb-hub-recent-row")];
        return {
          cols: Math.abs(cards[0].top - cards[1].top) < 2 ? 2 : 1,
          docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          rowOverflows: rows.filter((r) => r.scrollWidth > r.clientWidth + 1).length,
        };
      })()`);
        assert.equal(narrow.cols, 1, `${theme} ${width}px: stacked single column`);
        assert.equal(narrow.docOverflow, false, `${theme} ${width}px: no document overflow`);
        assert.equal(narrow.rowOverflows, 0, `${theme} ${width}px: no row overflow`);
      }
    }
  },
);

// paperboat-ui#522: a container sizes nothing by its content, so in a row it had no width at all
test("HubOverview takes the width of a flex row it is put in", options, async () => {
  await page.resize(1024, 760);
  await page.navigate(`${url}?theme=light`);
  await page.until('!!document.querySelector("#in-row .pb-hub-overview")');
  const widths = await page.ev<[number, number]>(`(() => {
    const row = document.getElementById("in-row");
    return [row.getBoundingClientRect().width, row.firstElementChild.getBoundingClientRect().width];
  })()`);
  assert.ok(widths[0] > 600, "the row is wide");
  assert.equal(widths[1], widths[0]);
});

test(
  "HubButton keeps name visible while truncating only address on narrow viewports and manages hover peek",
  options,
  async () => {
    await page.resize(1024, 760);
    await page.navigate(`${url}?theme=light`);
    await page.until('!!document.querySelector("#pill-narrow .pb-hub-pill")');

    const narrow = await page.ev<{
      pillOverflow: boolean;
      nameClipped: boolean;
      addressTruncated: boolean;
      statusVisible: boolean;
    }>(`(() => {
    const pill = document.querySelector("#pill-narrow .pb-hub-pill");
    const name = pill.querySelector(".pb-hub-pill-name");
    const addr = pill.querySelector(".pb-hub-pill-address");
    const status = pill.querySelector(".pb-hub-pill-status");
    return {
      pillOverflow: pill.scrollWidth > pill.clientWidth + 1,
      nameClipped: name.scrollWidth > name.clientWidth + 1,
      addressTruncated: addr.scrollWidth > addr.clientWidth,
      statusVisible: status.getBoundingClientRect().width > 0,
    };
  })()`);
    assert.equal(narrow.pillOverflow, false, "narrow pill fits its container");
    assert.equal(narrow.nameClipped, false, "hub name stays visible without truncation");
    assert.equal(narrow.addressTruncated, true, "remote address truncates with ellipsis");
    assert.equal(narrow.statusVisible, true, "remote status stays visible");

    // Hover opens peek; with the focus in the pill, Escape closes it
    const box = await page.ev<{ x: number; y: number; w: number; h: number }>(`(() => {
    const r = document.querySelector("#pill-wide .pb-hub-pill").getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  })()`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x + box.w / 2, y: box.y + box.h / 2 });
    assert.equal(await page.until('!!document.querySelector("#pill-wide .pb-hub-peek")'), true, "hover opens peek");
    await page.ev('document.querySelector("#pill-wide .pb-hub-pill").focus()');
    await page.key("Escape");
    assert.equal(await page.ev('!!document.querySelector("#pill-wide .pb-hub-peek")'), false, "Escape closes peek");

    // Local missing hub pill keeps local label and renders warning indicator, with the well's words
    const missingLocal = await page.ev<{ name: string; place: string; status: string; hasClass: boolean }>(`(() => {
    const pill = document.querySelector("#pill-local-missing .pb-hub-pill");
    return {
      name: pill.querySelector(".pb-hub-pill-name")?.textContent ?? "",
      place: pill.querySelector(".pb-hub-pill-place")?.textContent ?? "",
      status: pill.querySelector(".pb-hub-pill-status.is-missing")?.textContent ?? "",
      hasClass: pill.classList.contains("is-missing"),
    };
  })()`);
    assert.deepEqual(missingLocal, {
      name: "old-rig",
      place: "local",
      status: "can't find the folder",
      hasClass: true,
    });

    // the warning glyph is in ink (icons.toml: red is only for what failed); the words keep the danger text
    const colours = await page.ev<{ glyph: string; ink: string; words: string }>(`(() => {
    const pill = document.querySelector("#pill-local-missing .pb-hub-pill");
    const colour = (el) => getComputedStyle(el).color;
    return {
      glyph: colour(pill.querySelector(".pb-hub-pill-status.is-missing .pb-icon")),
      ink: colour(pill),
      words: colour(pill.querySelector(".pb-hub-pill-status.is-missing > span")),
    };
  })()`);
    assert.equal(colours.glyph, colours.ink, "the warning glyph is drawn in ink");
    assert.notEqual(colours.glyph, colours.words, "not in the red of the words beside it");

    // Clicking pill opens Hub Manager dialog, closing it via Escape returns focus without popping the peek
    await page.click(box.x + box.w / 2, box.y + box.h / 2);
    assert.equal(await page.until('!!document.querySelector(".dialog")'), true, "dialog opens");
    await page.key("Escape");
    assert.equal(await page.until('!document.querySelector(".dialog")'), true, "dialog closes");
    const afterClose = await page.ev<{ focused: boolean; peekShown: boolean }>(`(() => ({
    focused: document.activeElement === document.querySelector("#pill-wide .pb-hub-pill"),
    peekShown: !!document.querySelector("#pill-wide .pb-hub-peek"),
  }))()`);
    assert.equal(afterClose.focused, true, "focus returned to HubButton");
    assert.equal(afterClose.peekShown, false, "peek stays suppressed after Hub Manager closes");
  },
);

test(
  "HubButton shrinks a 60-character name with an ellipsis in a 220px slot, local and remote, and keeps the rest whole",
  options,
  async () => {
    await page.resize(1024, 760);
    await page.navigate(`${url}?theme=light`);
    await page.until('!!document.querySelector("#pill-long-remote .pb-hub-pill")');
    await page.ev("document.fonts.ready.then(() => true)");

    for (const [slot, kind] of [
      ["#pill-long-local", "local"],
      ["#pill-long-missing", "local, folder missing"],
      ["#pill-long-remote", "remote"],
    ]) {
      const m = await page.ev<{
        name: string;
        slotWidth: number;
        pillWidth: number;
        spill: number;
        ellipsis: string;
        truncated: boolean;
        title: string;
        label: string;
        restClipped: number;
        restShown: number;
      }>(`(() => {
      const pill = document.querySelector(${JSON.stringify(`${slot} .pb-hub-pill`)});
      const slot = pill.closest("div");
      const name = pill.querySelector(".pb-hub-pill-name");
      const box = getComputedStyle(pill);
      const inner = pill.getBoundingClientRect().right - parseFloat(box.paddingRight) - parseFloat(box.borderRightWidth);
      const rest = [...pill.children].filter((el) => el !== name && !el.matches(".pb-hub-pill-address, .pb-hub-pill-divider, .pb-hub-pill-sep, .pb-hub-pill-icon"));
      return {
        name: name.textContent,
        slotWidth: slot.getBoundingClientRect().width,
        pillWidth: pill.getBoundingClientRect().width,
        // how far the pill's last part runs past the pill's inner edge
        spill: Math.max(...[...pill.children].map((el) => el.getBoundingClientRect().right)) - inner,
        ellipsis: getComputedStyle(name).textOverflow,
        truncated: name.scrollWidth > name.clientWidth,
        title: pill.title,
        label: pill.getAttribute("aria-label"),
        // the place and the status keep their words whole, and are seen
        restClipped: rest.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
        restShown: rest.filter((el) => el.getBoundingClientRect().right <= inner + 0.5 && el.getBoundingClientRect().width > 0).length,
      };
    })()`);
      assert.equal(m.name.length, 60, `${kind}: the name is 60 characters`);
      assert.ok(
        m.pillWidth <= m.slotWidth + 0.5,
        `${kind}: the pill (${m.pillWidth}px) stays in its ${m.slotWidth}px slot`,
      );
      assert.ok(m.spill <= 0.5, `${kind}: nothing runs past the pill's edge (${m.spill}px past)`);
      assert.equal(m.ellipsis, "ellipsis", `${kind}: the name ends in an ellipsis`);
      assert.equal(m.truncated, true, `${kind}: the name is cut`);
      assert.ok(m.title.includes(m.name), `${kind}: the whole name stays in the title`);
      assert.ok((m.label ?? "").includes(m.name), `${kind}: the whole name stays in the aria-label`);
      assert.equal(m.restClipped, 0, `${kind}: the place and status are not cut`);
      assert.ok(m.restShown >= 1, `${kind}: the place or status is seen inside the pill`);
    }
  },
);

test("HubButton leaves Escape to the page unless the focus is in the pill or its peek", options, async () => {
  await page.resize(1024, 760);
  await page.navigate(`${url}?theme=light`);
  await page.until('!!document.querySelector("#pill-wide .pb-hub-pill")');
  const box = await page.ev<{ x: number; y: number }>(`(() => {
    const r = document.querySelector("#pill-wide .pb-hub-pill").getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  const peek = '!!document.querySelector("#pill-wide .pb-hub-peek")';
  const escapes = () => page.ev<string>('document.getElementById("elsewhere").dataset.escapes');

  // the peek is open from the pointer resting on the pill, the focus is in an input elsewhere
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
  assert.equal(await page.until(peek), true, "hover opens the peek");
  await page.ev('document.getElementById("elsewhere").focus()');
  await page.key("Escape");
  assert.equal(await escapes(), "1", "the one Escape reached the input");
  assert.equal(await page.ev(peek), true, "the peek is not the focus's to close: it stays while the pointer rests");

  // with the focus in the pill, Escape is the peek's: it closes, and the input does not hear it
  await page.ev('document.querySelector("#pill-wide .pb-hub-pill").focus()');
  await page.key("Escape");
  assert.equal(await page.ev(peek), false, "Escape closes the peek when the focus is in the pill");
  assert.equal(await escapes(), "1", "an Escape the peek took is not also the page's");
});

// paperboat-ui#522
test("a missing folder's words stay whole until the name is down to its first letters", options, async () => {
  await page.resize(1024, 760);
  await page.navigate(`${url}?theme=light`);
  await page.until('!!document.querySelector("#pill-missing-220 .pb-hub-pill")');
  await page.ev("document.fonts.ready.then(() => true)");
  const at = (width: number) =>
    page.ev<{ name: number; least: number; nameCut: boolean; wordsCut: boolean; spill: number }>(`(() => {
      const pill = document.querySelector("#pill-missing-${width} .pb-hub-pill"), name = pill.querySelector(".pb-hub-pill-name");
      const words = pill.querySelector(".pb-hub-pill-status > span"), probe = name.cloneNode();
      // its text's own width: a cut of less than a pixel still ends in an ellipsis
      const cut = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width > e.getBoundingClientRect().width + 0.01; };
      Object.assign(probe.style, { position: "absolute", width: "5ch", minWidth: "0" });
      name.parentElement.append(probe);
      const least = probe.getBoundingClientRect().width;
      probe.remove();
      return { name: name.getBoundingClientRect().width, least, nameCut: cut(name),
        wordsCut: cut(words), spill: pill.scrollWidth - pill.clientWidth };
    })()`);
  const roomy = await at(340);
  assert.equal(roomy.nameCut, true, "340 px: the name gives way");
  assert.equal(roomy.wordsCut, false, "340 px: the words are whole");
  const tight = await at(220);
  assert.ok(Math.abs(tight.name - tight.least) < 1, `220 px: five letters' room for the name (${tight.name} px)`);
  assert.equal(tight.wordsCut, true, "220 px: the words end in an ellipsis");
  assert.ok(tight.spill <= 0, "nothing runs past the pill");
});

test("forty recent hubs: the list stays in reach and scrolls to the last one", options, async () => {
  for (const [height, most] of [
    [1000, 420],
    [500, 300],
  ]) {
    await page.resize(1024, height);
    await page.navigate(`${url}?theme=light`);
    await page.until('!!document.querySelector("#pill-many .pb-hub-pill")');
    await page.ev(`(() => { const p = document.querySelector("#pill-many .pb-hub-pill");
      Object.assign(p.closest("div").style, { position: "fixed", top: "8px", left: "200px" }); p.focus(); })()`);
    assert.ok(await page.until('!!document.querySelector("#pill-many .pb-hub-peek")'), "the list shows");
    await page.settle();
    const m = await page.ev<{ list: number; foot: number; last: boolean; head: boolean }>(`(() => {
      const peek = document.querySelector("#pill-many .pb-hub-peek"), list = peek.querySelector("ul");
      const rows = [...peek.querySelectorAll("button")], last = rows.at(-1);
      last.focus();
      const seen = (e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); };
      return { list: list.getBoundingClientRect().height, foot: peek.getBoundingClientRect().bottom,
        last: seen(last), head: seen(peek.querySelector(".pb-hub-peek-head b")) };
    })()`);
    assert.ok(m.list <= most + 1, `${height} px: the list is ${m.list} px high`);
    assert.ok(m.foot <= height, `${height} px: it ends in the window`);
    assert.ok(m.last && m.head, `${height} px: the last hub can be reached, under its heading`);
  }
});

test("a hub's glyph has the room it is drawn in: 16 px, in the pill and in its list", options, async () => {
  await page.resize(1024, 760);
  await page.navigate(`${url}?theme=light`);
  await page.until('!!document.querySelector("#pill-many .pb-hub-pill")');
  await page.ev('document.querySelector("#pill-many .pb-hub-pill").focus()');
  assert.ok(await page.until('!!document.querySelector("#pill-many .pb-hub-peek")'), "the list shows");
  const m = await page.ev<{ pill: number; row: number; attr: string | null; gap: number }>(`(() => {
    const w = (e) => e.getBoundingClientRect(), row = document.querySelector("#pill-many .pb-hub-peek-row");
    const pill = document.querySelector("#pill-many .pb-hub-pill-icon"), icon = row.querySelector("svg");
    return { pill: w(pill).width, row: w(icon).width, attr: pill.getAttribute("width"),
      gap: w(row.querySelector(".pb-hub-peek-main")).left - w(icon).right - parseFloat(getComputedStyle(row).columnGap) };
  })()`);
  assert.deepEqual([m.pill, m.row, m.attr], [16, 16, null]);
  assert.ok(Math.abs(m.gap) < 0.5, `it doesn't run into the name's gap (${m.gap} px)`);
});
