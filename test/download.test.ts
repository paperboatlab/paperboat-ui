// download: a file saved from the page, as every app's "Save as" in a browser tab does it. Driven in jsdom.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { download } from "../src/controls/download.ts";

test("a file is saved under its name, and its address goes a second later, when the browser has read it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dom = new JSDOM("<!doctype html><body></body>");
  Object.assign(globalThis, { document: dom.window.document });
  const live = new Map<string, Blob>();
  t.mock.method(URL, "createObjectURL", (data: Blob) => {
    live.set("blob:one", data);
    return "blob:one";
  });
  t.mock.method(URL, "revokeObjectURL", (url: string) => void live.delete(url));
  const pressed: { name: string; data?: Blob; inPage: boolean }[] = [];
  dom.window.HTMLAnchorElement.prototype.click = function () {
    pressed.push({ name: this.download, data: live.get(this.href), inPage: this.isConnected });
  };
  const data = new Blob(["a,b\n1,2\n"]);
  download("levels.csv", data);
  assert.deepEqual(pressed, [{ name: "levels.csv", data, inPage: true }]);
  assert.equal(dom.window.document.querySelector("a"), null, "nothing of it stays in the page");
  t.mock.timers.tick(999);
  assert.equal(live.size, 1, "the browser may still be reading it");
  t.mock.timers.tick(1);
  assert.equal(live.size, 0);
});
