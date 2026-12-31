// What the offer of an example's app says (paperboat#1254).
import assert from "node:assert/strict";
import { test } from "node:test";
import { appOffer, appOfferWords, type NeedsApp, reopenEnds, reopenLines } from "../src/offers/appOfferModel.ts";

const update: NeedsApp = {
  app: "rig",
  label: "Rig",
  needed: "0.2.0",
  have: "0.1.0",
  action: "update",
  example: "Motor rig",
};
const install: NeedsApp = { ...update, have: "", action: "install" };
const later = { ...update, paperboat: "0.22.0" };

test("a failure's needs_app is read, anything else isn't", () => {
  assert.deepEqual(appOffer({ needs_app: { ...update, command: "paperboat app update rig" } }), update);
  assert.deepEqual(appOffer({ needs_app: later }), later);
  for (const x of [undefined, {}, { needs_app: null }, { needs_app: { app: "rig", example: "x", action: "no" } }])
    assert.equal(appOffer(x), undefined);
});

test("one sentence and one key: the install, or the update", () => {
  assert.deepEqual(appOfferWords(install), {
    title: "Install Rig?",
    text: "Motor rig opens with Rig 0.2.0, which you don't have.",
    ok: "Install and open",
  });
  assert.deepEqual(appOfferWords(update), {
    title: "Update Rig?",
    text: "Motor rig opens with Rig 0.2.0; you have 0.1.0.",
    ok: "Update and open",
  });
});

test("Paperboat first, with the key to its update where this is that Paperboat", () => {
  const needs = "Motor rig opens with Rig 0.2.0, which needs Paperboat 0.22.0.";
  assert.deepEqual(appOfferWords(later, { paperboatKey: "Update Paperboat" }), {
    title: "Update Paperboat first",
    text: needs,
    ok: "Update Paperboat",
  });
  assert.deepEqual(appOfferWords(later), {
    title: "Update Paperboat first",
    text: `${needs} Update it on the computer that runs this hub.`,
  });
});

test("a guest reads that the host has to, and has nothing to press", () => {
  for (const [n, text] of [
    [
      install,
      "Motor rig opens with Rig 0.2.0, which the computer that shares this hub doesn't have. The host has to install it.",
    ],
    [update, "Motor rig opens with Rig 0.2.0; the computer that shares this hub has 0.1.0. The host has to update it."],
    [later, "Motor rig opens with Rig 0.2.0, which needs Paperboat 0.22.0. The host has to update it."],
  ] as const) {
    const said = appOfferWords(n, { guest: true, paperboatKey: "Update Paperboat" });
    assert.equal(said.text, text);
    assert.equal(said.ok, undefined);
  }
});

test("inside the app itself, the key opens the Launcher, and the sentence says to close the app first", () => {
  assert.deepEqual(appOfferWords(update, { inApp: true }), {
    title: "Update Rig?",
    text: "Motor rig opens with Rig 0.2.0; you have 0.1.0. Close Rig, then update it in the Launcher.",
    ok: "Open Launcher",
  });
  assert.equal(
    appOfferWords(install, { inApp: true }).text,
    "Motor rig opens with Rig 0.2.0, which you don't have. Install it in the Launcher.",
  );
  // Paperboat first and a guest read as everywhere else
  assert.deepEqual(appOfferWords(later, { inApp: true, paperboatKey: "Update Paperboat" }).ok, "Update Paperboat");
  assert.equal(appOfferWords(update, { inApp: true, guest: true }).ok, undefined);
});

test("where Paperboat can close the app and open it again, one key does it, and one sentence says so", () => {
  const self = { self: true, ends: [] };
  assert.deepEqual(appOfferWords(update, { inApp: true, reopen: self }), {
    title: "Update Rig?",
    text: "Motor rig opens with Rig 0.2.0; you have 0.1.0. Rig saves your work, closes, updates and opens again where you were.",
    ok: "Update and open",
  });
  // another app's example: nothing here closes
  assert.deepEqual(appOfferWords(install, { inApp: true, reopen: { self: false, ends: [] } }), {
    title: "Install Rig?",
    text: "Motor rig opens with Rig 0.2.0, which you don't have.",
    ok: "Install and open",
  });
  // Paperboat first and a guest have no such key
  assert.equal(
    appOfferWords(later, { inApp: true, reopen: self, paperboatKey: "Update Paperboat" }).ok,
    "Update Paperboat",
  );
  assert.equal(appOfferWords(update, { inApp: true, reopen: self, guest: true }).ok, undefined);
});

test("what ends, and an app that is still working, are said before the key", () => {
  assert.equal(reopenEnds({ ok: true }), undefined);
  assert.deepEqual(
    reopenEnds({ app: "rig", ends: [{ kind: "people", words: "2 people are in Lab; what runs there ends" }] }),
    ["2 people are in Lab; what runs there ends."],
  );
  assert.deepEqual(reopenLines("Rig", { ends: ["2 people are in Lab; what runs there ends"], working: true }), [
    "Rig is still working. Closing now stops it; what it is doing or hasn't saved is lost.",
    "2 people are in Lab; what runs there ends",
  ]);
});
