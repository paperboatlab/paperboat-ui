import assert from "node:assert/strict";
import { test } from "node:test";
import { applyScale, placeIn } from "../src/theme/scale.ts";
import { parseSettings } from "../src/workspace/settings.ts";

test("settings.json: the scale, 1 when unset or unknown", () => {
  assert.equal(parseSettings({ scale: 0.75 }).scale, 0.75);
  assert.equal(parseSettings({ scale: 1.25, theme: "dark" }).scale, 1.25);
  for (const v of [undefined, 2, "1.25", 0, null]) assert.equal(parseSettings({ scale: v }).scale, 1);
  assert.equal(parseSettings(null).scale, 1);
});

const page = () => {
  const props = new Map<string, string>();
  return {
    style: {
      zoom: "",
      setProperty: (k: string, v: string) => props.set(k, v),
      removeProperty: (k: string) => props.delete(k),
    } as unknown as CSSStyleDeclaration,
    props,
  };
};

test("a Paperboat window zooms itself; a browser tab takes CSS zoom", () => {
  const zoomed: number[] = [];
  const win = page();
  applyScale(1.25, win, { setZoom: (f) => zoomed.push(f) });
  assert.deepEqual(zoomed, [1.25]);
  assert.equal(win.style.zoom, "");
  assert.equal(win.props.size, 0);

  const tab = page();
  applyScale(0.75, tab, undefined);
  assert.equal(tab.style.zoom, "0.75");
  assert.equal(tab.props.get("--page-zoom"), "0.75");
  applyScale(1, tab, undefined); // back to Default: nothing left on <html>
  assert.equal(tab.style.zoom, "");
  assert.equal(tab.props.size, 0);
});

// at an interface scale in a browser tab the screen's pixels aren't the page's (paperboat-ui#1033)
test("placeIn: a rectangle and a point of the screen as a place in an element, in the page's pixels", () => {
  const host = (zoom: number) =>
    ({ currentCSSZoom: zoom, getBoundingClientRect: () => ({ left: 100, top: 50 }) }) as unknown as Element;
  const rect = { left: 150, top: 300, right: 250, bottom: 350 };
  assert.deepEqual(placeIn(host(1.25), rect), { left: 40, top: 200, right: 120, bottom: 240, width: 80, height: 40 });
  assert.deepEqual(placeIn(host(0.5), rect), { left: 100, top: 500, right: 300, bottom: 600, width: 200, height: 100 });
  assert.deepEqual(placeIn(host(1), rect), { left: 50, top: 250, right: 150, bottom: 300, width: 100, height: 50 });
  assert.deepEqual(placeIn(host(1.25), { x: 225, y: 75 }), { x: 100, y: 20 });
});
