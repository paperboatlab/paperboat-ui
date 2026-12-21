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

    // Hover opens peek, Escape closes it
    const box = await page.ev<{ x: number; y: number; w: number; h: number }>(`(() => {
    const r = document.querySelector("#pill-wide .pb-hub-pill").getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  })()`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x + box.w / 2, y: box.y + box.h / 2 });
    assert.equal(await page.until('!!document.querySelector("#pill-wide .pb-hub-peek")'), true, "hover opens peek");
    await page.key("Escape");
    assert.equal(await page.ev('!!document.querySelector("#pill-wide .pb-hub-peek")'), false, "Escape closes peek");

    // Local missing hub pill keeps local label and renders warning indicator
    const missingLocal = await page.ev<{ name: string; place: string; status: string; hasClass: boolean }>(`(() => {
    const pill = document.querySelector("#pill-local-missing .pb-hub-pill");
    return {
      name: pill.querySelector(".pb-hub-pill-name")?.textContent ?? "",
      place: pill.querySelector(".pb-hub-pill-place")?.textContent ?? "",
      status: pill.querySelector(".pb-hub-pill-status.is-missing")?.textContent ?? "",
      hasClass: pill.classList.contains("is-missing"),
    };
  })()`);
    assert.deepEqual(missingLocal, { name: "old-rig", place: "local", status: "missing", hasClass: true });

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
