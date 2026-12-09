// A submenu's row (Open recent ›, Blocks' Turn into): a click opens it or keeps it open, never closes it, so a pointer
// that hovers then clicks, and a tap (pointerenter then click), both leave it open (paperboat-ui#145). Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/menu-sub-test.mjs");
await build({
  stdin: {
    contents: 'export { Menu } from "./src/menus/Menu.tsx";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const { Menu } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("a submenu's row: hover then click, a tap, or two clicks keep it open; leaving closes it", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let picked = "";
  const items = [
    {
      id: "turn",
      label: "Turn into",
      run: () => {},
      sub: [
        {
          id: "h2",
          label: "Heading 2",
          run: () => {
            picked = "h2";
          },
        },
      ],
    },
  ];
  await act(async () => root.render(h(Menu, { label: "Block", items, onClose: () => {} })));
  const wrap = host.querySelector(".menu-sub-wrap")!,
    row = wrap.querySelector("button")!;
  // React makes pointer enter and leave from over and out, as a browser sends them
  const fire = (el: Element, type: string) =>
    act(async () => {
      const ev = type === "pointerenter" ? "pointerover" : type === "pointerleave" ? "pointerout" : type;
      el.dispatchEvent(
        new dom.window.MouseEvent(ev, { bubbles: true, relatedTarget: ev === "pointerout" ? document.body : null }),
      );
    });
  const open = () => !!host.querySelector(".menu-sub");
  await fire(wrap, "pointerenter");
  await fire(row, "click"); // a mouse that points, then clicks; a tap does the same
  assert.ok(open(), "hover then click: open");
  await fire(row, "click");
  assert.ok(open(), "clicked again: still open");
  await fire(wrap, "pointerleave");
  assert.ok(!open(), "left: closed");
  await fire(row, "click");
  assert.ok(open(), "a click alone opens it");
  await act(async () => {
    [...host.querySelectorAll(".menu-sub .menu-item")]
      .find((b) => b.textContent?.includes("Heading 2"))!
      .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
  assert.equal(picked, "h2", "its item picked");
  await act(async () => root.unmount());
});

test("on touch: a tap opens the submenu, and lifting the finger (a touch pointer leaving) doesn't close it before its item is tapped", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let picked = "";
  const items = [
    {
      id: "turn",
      label: "Turn into",
      run: () => {},
      sub: [
        {
          id: "h2",
          label: "Heading 2",
          run: () => {
            picked = "h2";
          },
        },
      ],
    },
  ];
  await act(async () => root.render(h(Menu, { label: "Block", items, onClose: () => {} })));
  const wrap = host.querySelector(".menu-sub-wrap")!,
    row = wrap.querySelector("button")!;
  // a touch pointer's events: over on the tap, out when the finger lifts, then the click
  const touch = (el: Element, type: string) =>
    act(async () => {
      const ev = new dom.window.MouseEvent(type, {
        bubbles: true,
        relatedTarget: type === "pointerout" ? document.body : null,
      });
      Object.defineProperty(ev, "pointerType", { value: "touch" });
      el.dispatchEvent(ev);
    });
  await touch(row, "pointerover");
  await touch(row, "pointerout");
  await touch(row, "click");
  assert.ok(host.querySelector(".menu-sub"), "tapped: open, though the finger lifted");
  const item = [...host.querySelectorAll(".menu-sub .menu-item")].find((b) => b.textContent?.includes("Heading 2"))!;
  await touch(item, "pointerover");
  await touch(item, "pointerout");
  assert.ok(host.querySelector(".menu-sub"), "its item's tap began: still open");
  await touch(item, "click");
  assert.equal(picked, "h2", "and it picks");
  await act(async () => root.unmount());
});
