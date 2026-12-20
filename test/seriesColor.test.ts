// The public series resolver reads the active theme and falls back outside a styled page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { seriesColor } from "../src/theme/drawTokens.ts";

test("seriesColor exports the theme token lookup and the six light fallbacks", () => {
  const doc = Object.getOwnPropertyDescriptor(globalThis, "document");
  const style = Object.getOwnPropertyDescriptor(globalThis, "getComputedStyle");
  try {
    Object.defineProperty(globalThis, "document", { configurable: true, value: undefined });
    assert.equal(seriesColor(0), "#2a78d6");
    assert.equal(seriesColor(1), "#eb6834");
    assert.equal(seriesColor(5), "#6250d6");
    assert.equal(seriesColor(6), "#2a78d6");

    const rootElement = {} as Element;
    const element = {} as Element;
    Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: rootElement } });
    const read: Element[] = [];
    Object.defineProperty(globalThis, "getComputedStyle", {
      configurable: true,
      value: (from: Element) => {
        read.push(from);
        return { getPropertyValue: (name: string) => (name === "--series-3" ? "  var(--accent)  " : "") };
      },
    });
    assert.equal(seriesColor(2), "var(--accent)", "uses the document theme token");
    assert.equal(seriesColor(2, element), "var(--accent)", "can use an element in another theme");
    assert.deepEqual(read, [rootElement, element]);
    assert.equal(seriesColor(0), "#2a78d6", "an unset token keeps the fallback");
  } finally {
    if (doc) Object.defineProperty(globalThis, "document", doc);
    else Reflect.deleteProperty(globalThis, "document");
    if (style) Object.defineProperty(globalThis, "getComputedStyle", style);
    else Reflect.deleteProperty(globalThis, "getComputedStyle");
  }
});
