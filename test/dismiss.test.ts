import assert from "node:assert/strict";
import test from "node:test";
import { dismissOnEscape, dismissOnPress, FLOATS_FROM_FIELD, type DismissLayer } from "../src/dialogs/dismissModel.ts";

const target = (id: string) => ({ id }) as unknown as EventTarget;
const inside =
  (...ids: string[]) =>
  (t: EventTarget | null) =>
    ids.includes((t as unknown as { id: string })?.id);

// a layer named for the reader, its defaults those of a popover
const layer = (_name: string, contains: DismissLayer["contains"], extra: Partial<DismissLayer> = {}): DismissLayer => ({
  contains,
  outside: true,
  escape: true,
  close: () => undefined,
  ...extra,
});

test("dismissOnPress closes every layer above the surface that was pressed", () => {
  const parent = layer("parent", inside("parent"));
  const child = layer("child", inside("child"));
  const other = layer("other", inside("other"));
  // Pressing the parent's background closes the child and any layer above it, not the parent.
  assert.deepEqual(dismissOnPress([parent, child, other], target("parent")), [2, 1]);
});

test("dismissOnPress leaves the surface under the press and everything below it open", () => {
  const parent = layer("parent", inside("parent"));
  const child = layer("child", inside("child"));
  assert.deepEqual(dismissOnPress([parent, child], target("child")), []);
  assert.deepEqual(dismissOnPress([parent, child], target("elsewhere")), [1, 0]);
});

test("dismissOnPress leaves a toggle's own surface to the toggle", () => {
  const popover = layer("popover", inside("popover"), { trigger: inside("toggle") });
  const under = layer("under", inside("under"));
  assert.deepEqual(dismissOnPress([under, popover], target("toggle")), []);
});

test("a layer that opts out of outside dismissal shields the layers under it", () => {
  const alert = layer("alert", inside("alert"), { outside: false });
  const under = layer("under", inside("under"));
  assert.deepEqual(dismissOnPress([under, alert], target("elsewhere")), []);
});

test("Escape closes only the top layer, and stops at one that opts out", () => {
  const under = layer("under", inside("under"));
  const top = layer("top", inside("top"));
  assert.equal(dismissOnEscape([under, top]), 1);
  assert.equal(dismissOnEscape([under, layer("quiet", inside("quiet"), { escape: false })]), undefined);
  assert.equal(dismissOnEscape([]), undefined);
});

test("a press on something draggable (a variable on its way to a field) closes nothing", () => {
  const card = layer("card", inside("card"));
  const handle = {
    id: "row",
    closest: (sel: string) => (sel === '[draggable="true"]' ? {} : null),
  } as unknown as EventTarget;
  assert.deepEqual(dismissOnPress([card], handle), []);
  assert.deepEqual(dismissOnPress([card], target("canvas")), [0]);
});

test("a press on a field's floating list is inside the field's surface: nothing closes", () => {
  const card = layer("card", inside("card"));
  const hint = { closest: (sel: string) => (sel === `[${FLOATS_FROM_FIELD}]` ? {} : null) } as unknown as EventTarget;
  assert.deepEqual(dismissOnPress([card], hint), []);
  assert.deepEqual(dismissOnPress([card], target("elsewhere")), [0]);
});

test("Escape in a field whose list is open closes the list, not the surface", () => {
  const card = layer("card", inside("card"));
  const field = (expanded: string) =>
    ({
      getAttribute: (a: string) => ({ "aria-autocomplete": "list", "aria-expanded": expanded })[a] ?? null,
    }) as unknown as EventTarget;
  assert.equal(dismissOnEscape([card], field("true")), undefined);
  assert.equal(dismissOnEscape([card], field("false")), 0);
  assert.equal(dismissOnEscape([card], target("card")), 0);
});

test("a press on a toast closes nothing: it lies over whatever is open", () => {
  const dialog = layer("dialog", inside("dialog"));
  const press = { id: "x", closest: (sel: string) => (sel === ".toasts" ? {} : null) } as unknown as EventTarget;
  assert.deepEqual(dismissOnPress([dialog], press), []);
});

test("Escape in a find field with words in it takes them out, and closes nothing", () => {
  const card = layer("card", inside("card"));
  const field = (words: boolean) =>
    ({
      getAttribute: (a: string) => (a === "data-takes-escape" && words ? "true" : null),
    }) as unknown as EventTarget;
  assert.equal(dismissOnEscape([card], field(true)), undefined);
  assert.equal(dismissOnEscape([card], field(false)), 0);
});
