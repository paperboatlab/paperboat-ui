// What the offer of an example's app says (paperboat#1254).
import assert from "node:assert/strict";
import { test } from "node:test";
import { appOffer, appOfferWords, type NeedsApp } from "../src/offers/appOfferModel.ts";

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
