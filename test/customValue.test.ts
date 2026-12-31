// A Select's own value (`custom`, Simplicial's replay speed): parsed, kept between its limits, stepped; and Select
// itself, driven in jsdom: Custom… turns the popup into the field, Enter sets the value, the well shows it with its unit.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { customText, parseCustom, stepCustom } from "../src/controls/customValue.ts";

const SPEED = { min: 0.1, max: 100, step: 0.1, unit: "×" };

test("typed: a number, with or without its unit, kept between the limits; anything else is no value", () => {
  assert.equal(parseCustom("7.5", SPEED), 7.5);
  assert.equal(parseCustom(" 7.5x ", SPEED), 7.5);
  assert.equal(parseCustom("7,5 ×", SPEED), 7.5);
  assert.equal(parseCustom("500", SPEED), 100, "clamped to the top");
  assert.equal(parseCustom("0.01", SPEED), 0.1, "and to the bottom");
  assert.equal(parseCustom("1.23456", SPEED), 1.23, "to the step's decimals and one more");
  for (const bad of ["", "fast", "1/2", "--1"]) assert.equal(parseCustom(bad, SPEED), undefined, bad);
});

test("↑ ↓ step by 0.1, Shift by 1, never past the limits, without float dust", () => {
  assert.equal(stepCustom(0.2, 1, false, SPEED), 0.3);
  assert.equal(stepCustom(7.5, -1, true, SPEED), 6.5);
  assert.equal(stepCustom(99.95, 1, true, SPEED), 100);
  assert.equal(stepCustom(0.1, -1, false, SPEED), 0.1);
  assert.equal(customText(7.5, SPEED), "7.5×");
});

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  innerWidth: 1440,
  innerHeight: 900,
  IS_REACT_ACT_ENVIRONMENT: true,
  addEventListener: dom.window.addEventListener.bind(dom.window),
  removeEventListener: dom.window.removeEventListener.bind(dom.window),
});
dom.window.HTMLElement.prototype.scrollIntoView = () => {}; // jsdom lays nothing out
const out = path.join(import.meta.dirname, "../node_modules/.cache/select-custom-test.mjs");
await build({
  stdin: {
    contents: 'export { Select } from "./src/controls/Select.tsx";',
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
const { Select } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("Custom…: the popup becomes the field; Enter sets the value, clamped; the well and the menu show it", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let value = 1;
  const render = () =>
    act(async () =>
      root.render(
        h(Select, {
          label: "Replay speed",
          value,
          onChange: (v: number) => {
            value = v;
          },
          options: [0.1, 1, 10].map((x) => ({ value: x, label: `${x}×` })),
          custom: SPEED,
        }),
      ),
    );
  await render();
  const well = () => host.querySelector<HTMLButtonElement>("button.select")!;
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
  const items = () =>
    [...document.querySelectorAll(".select-menu .menu-item")].map((i) => [
      i.textContent,
      i.getAttribute("aria-checked"),
    ]);

  await click(well());
  assert.deepEqual(items(), [
    ["0.1×", "false"],
    ["1×", "true"],
    ["10×", "false"],
    ["Custom…", "false"],
  ]);
  assert.ok(document.querySelector(".select-menu hr"), "a line over Custom…");
  await click([...document.querySelectorAll(".select-menu .menu-item")].at(-1)!);
  const field = () => document.querySelector<HTMLInputElement>(".select-custom input")!;
  assert.ok(field(), "the popup holds the field");
  assert.equal(document.activeElement, field(), "focused");
  assert.equal(document.querySelector(".select-menu"), null, "instead of the menu");

  const type = (text: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(field(), text);
      field().dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  const key = (k: string, shiftKey = false) =>
    act(async () => {
      field().dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true }));
    });
  await type("7.4");
  await key("ArrowUp");
  assert.equal(field().value, "7.5", "↑: 0.1 more");
  await key("Enter");
  assert.equal(value, 7.5);
  assert.equal(document.querySelector(".select-custom"), null, "closed");
  await render();
  assert.equal(well().textContent, "7.5×", "the well shows the value with its unit");
  await click(well());
  assert.deepEqual(items().at(-1), ["Custom (7.5×)…", "true"], "and the menu checks it");

  await click([...document.querySelectorAll(".select-menu .menu-item")].at(-1)!);
  await type("500");
  await key("Enter");
  assert.equal(value, 100, "past the top: the top");
  await render();
  await click(well());
  await click([...document.querySelectorAll(".select-menu .menu-item")].at(-1)!);
  await type("fast");
  assert.equal(document.querySelector(".select-custom .well")!.classList.contains("error"), true, "no number: marked");
  await key("Enter");
  assert.equal(value, 100, "and Enter sets nothing");
  await key("Escape");
  assert.equal(document.querySelector(".select-custom"), null, "Esc closes it");
  await act(async () => root.unmount());
});

test("an option's icon stands before its name, in the well and in the menu", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const options = [
    { value: "out", label: "Digital output", icon: "pin-digital-out" },
    { value: "pwm", label: "PWM output", icon: "pin-pwm-out" },
  ];
  await act(async () => root.render(h(Select, { label: "What pin D9 is", value: "pwm", options, onChange: () => {} })));
  const drawn = (el: Element) => el.querySelector(".pb-icon:not(.chev):not(.check)")?.innerHTML;
  const well = host.querySelector<HTMLButtonElement>(".well.select")!;
  await act(async () => well.click());
  const items = [...document.querySelectorAll(".select-menu .menu-item")];
  assert.equal(items.length, 2);
  assert.ok(drawn(items[0]!) && drawn(items[1]!) && drawn(items[0]!) !== drawn(items[1]!), "each its own");
  assert.equal(drawn(well), drawn(items[1]!), "the well shows the chosen one's");
  await act(async () => root.unmount());
});
