// The editor settings in settings.json (paperboat-ui#124): `editor.*` keys in the kit's schema, the one-time move from
// an app's TOML keeping what the user set (their own themes too), and a change written as the keys that differ.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_EDITOR_SETTINGS } from "../../src/editor/settings.ts";
import { editorFromToml, editorOf, editorPatch } from "../../src/editor/useEditorSettings.ts";
import { SETTINGS } from "../../src/settings/settingsSchema.ts";
import { parseSettings } from "../../src/workspace/settings.ts";
import { FONT_SIZES, LINE_HEIGHTS, TAB_SIZES } from "../../src/settings/editorChoices.ts";

const TOML = `[ui]
theme = "dark"

[editor]
theme = "mine"   # the user's own
font_size = 14
keymap = "vim"
wrap = true

[themes.mine]
base = "fleet"
keyword = "#ff9e64"
`;

test("an app's TOML moves into settings.json keys: only what the user set there, and their themes", () => {
  const p = editorFromToml(TOML);
  assert.equal(p["editor.keymap"], "vim");
  assert.equal(p["editor.fontSize"], 14);
  assert.equal(p["editor.wrap"], true);
  assert.equal(p["editor.theme"], "mine");
  assert.deepEqual(p["editor.themes"], { mine: { base: "fleet", keyword: "#ff9e64" } });
  assert.equal("editor.tabSize" in p, false, "a default isn't the user's: never moved");
  assert.deepEqual(
    Object.keys(editorFromToml('[editor]\nkeymap = "emacs"\nwrap = true\n')),
    ["editor.wrap"],
    "a value the editor doesn't take isn't moved",
  );
  assert.deepEqual(editorFromToml(null), {});
  assert.throws(() => editorFromToml("[editor\nbroken"), /can't read it/); // neither moved nor marked: tried again next start
  // read back through the schema and editorOf: the same settings
  const e = editorOf(parseSettings(p));
  assert.equal(e.keymap, "vim");
  assert.equal(e.theme, "mine");
  assert.deepEqual(e.themes, { mine: { base: "fleet", keyword: "#ff9e64" } });
});

test("the schema's editor defaults are the editor's, and a change is the keys that differ", () => {
  for (const [k, v] of Object.entries(DEFAULT_EDITOR_SETTINGS))
    assert.deepEqual(SETTINGS.find((s) => s.key === `editor.${k}`)?.default, v, k);
  assert.deepEqual(editorOf(parseSettings({})), DEFAULT_EDITOR_SETTINGS);
  assert.deepEqual(editorPatch({ ...DEFAULT_EDITOR_SETTINGS, keymap: "helix" }, DEFAULT_EDITOR_SETTINGS), {
    "editor.keymap": "helix",
  });
  // a theme no longer built in, and not the user's: the default
  assert.equal(editorOf(parseSettings({ "editor.theme": "ink" })).theme, DEFAULT_EDITOR_SETTINGS.theme);
  assert.equal(editorOf(parseSettings({ "editor.keymap": "emacs", "editor.fontSize": 99 })).keymap, "standard");
  // the sizes the file takes are the ones Settings › Editor offers (editorChoices.ts)
  assert.equal(editorOf(parseSettings({ "editor.fontSize": 14 })).fontSize, 14);
  assert.equal(editorOf(parseSettings({ "editor.fontSize": 32 })).fontSize, DEFAULT_EDITOR_SETTINGS.fontSize);
  for (const [key, list] of [
    ["editor.fontSize", FONT_SIZES],
    ["editor.lineHeight", LINE_HEIGHTS],
    ["editor.tabSize", TAB_SIZES],
  ] as const) {
    const setting = SETTINGS.find((s) => s.key === key);
    assert.deepEqual(setting && "values" in setting ? setting.values : undefined, list, key);
  }
});
