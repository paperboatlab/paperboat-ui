import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// An export that takes minutes can be stopped where it was started (articula#651): while it goes, the dialog's key is
// Stop, with what is happening beside it, and the other key closes the dialog only. TRANSFER_SHOTS=<dir> saves pictures.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 60_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("transfer", { width: 900, height: 560 });
  url = await page.bundle("test/transfer.page.tsx");
});
after(() => page?.close());

const open = async (query = "") => {
  await page.navigate(`${url}${query}`);
  assert.ok(await page.until("!!document.querySelector('.transfer .key.primary')"));
  await page.settle();
};
/** The line beside the keys, then each key: its words, and "off" for one that can't be pressed. */
const foot = () =>
  page.ev<string[]>(`[document.querySelector(".transfer-say").textContent,
    ...[...document.querySelectorAll(".dialog-actions .key")].map((k) =>
      [...k.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("") + (k.disabled ? ", off" : ""))]`);
const press = async (at: string) => {
  await page.click(...(await page.middle(`document.querySelector('${at}')`)));
  await page.settle();
};
const PRIMARY = ".transfer .key.primary";

test("an export that goes is stopped with the key that started it", options, async () => {
  await open();
  assert.deepEqual(await foot(), ["Builds the model", "Export FMU", "Cancel"]);
  await press(PRIMARY);
  assert.deepEqual(await foot(), ["Building the FMU…", "Stop", "Close"]);
  page.save("TRANSFER_SHOTS", "stop", await page.shot());
  await press(PRIMARY);
  assert.deepEqual(await foot(), ["Builds the model", "Export FMU", "Cancel"]);
  assert.deepEqual(await page.ev("window.did"), ["run", "stop"]);
});

test("one that can't be stopped says so with a key that waits", options, async () => {
  await open("?stop=0");
  await press(PRIMARY);
  assert.deepEqual(await foot(), ["Builds the model", "Building the FMU…, off", "Cancel"]);
});

test("a kind whose key is off stays open, with why in its row and beside the key", options, async () => {
  const why = "The host hasn't let you run code in this hub. Ask the host to allow it.";
  await open(`?keyWhy=${encodeURIComponent(why)}`);
  assert.deepEqual(await foot(), [why, "Export FMU, off", "Cancel"]);
  assert.deepEqual(
    await page.ev(`[...document.querySelectorAll(".transfer-kinds [role=option]")].map((o) =>
      [o.getAttribute("aria-selected"), o.getAttribute("aria-disabled"), o.title, o.querySelector("small").textContent])`),
    [["true", null, why, why]],
  );
  page.save("TRANSFER_SHOTS", "key-off", await page.shot());
  await press(PRIMARY);
  assert.deepEqual(await page.ev("window.did"), []);
});
