// Ctrl K's row for each setting (src/settings/settingItems.ts) and for each page of a guide (src/help/guideItems.ts,
// src/guide-pages.js).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { enterWord } from "../src/commands/panel.ts";
import { findItems, indexItems } from "../src/commands/searchList.ts";
import { guidePage, guidePages } from "../src/guide-pages.js";
import { guideItems } from "../src/help/guideItems.ts";
import { settingItems } from "../src/settings/settingItems.ts";
import { SETTINGS, type SettingSpec } from "../src/settings/settingsSchema.ts";

const ALL = [...new Set((SETTINGS as readonly SettingSpec[]).map((s) => s.page))].map((id) => ({ id, label: id }));

test("every setting with a control says what it does, has 4 to 8 other words, and a name of its own", () => {
  const items = settingItems(ALL, () => {});
  const without = (SETTINGS as readonly SettingSpec[]).filter((s) => !s.search).map((s) => s.key);
  assert.deepEqual(without, ["editor.themes"], "the user's own themes have no control: they are picked under Theme");
  for (const it of items) {
    assert.ok(it.description && it.description.length <= 80 && it.description.endsWith("."), it.id);
    assert.ok(it.alias!.length >= 4 && it.alias!.length <= 8, it.id);
    assert.ok(
      it.alias!.every((w) => w.length <= 24),
      it.id,
    );
    assert.equal(enterWord(it), "change");
  }
  const names = items.map((it) => it.label);
  assert.equal(new Set(names).size, names.length, "two settings with one name can't be told apart in a list");
});

test("only the pages the window has are rows, and each opens Settings at itself", () => {
  const opened: string[] = [];
  const own = {
    key: "x.solver",
    page: "x",
    label: "Solver",
    search: { description: "How it solves.", alias: ["ode"] },
  };
  const items = settingItems(
    [
      { id: "general", label: "General" },
      { id: "x", label: "X" },
    ],
    (page) => opened.push(page),
    [own],
  );
  assert.ok(items.every((it) => it.detail === "General" || it.detail === "X"));
  const typed = (q: string) => findItems(indexItems(items), items, q)[0]?.it;
  typed("dark mode").run();
  typed("solver").run();
  assert.deepEqual(opened, ["general#theme", "x#x.solver"]);
  assert.equal(typed("vim"), undefined, "no editor in this window");
});

test("the words people use find the setting", () => {
  const items = settingItems(ALL, () => {});
  const first = (q: string) =>
    findItems(indexItems(items), items, q)
      .slice(0, 3)
      .map((f) => f.it.id);
  for (const [q, id] of [
    ["vim", "setting:editor.keymap"],
    ["font size", "setting:editor.fontSize"],
    ["dark", "setting:theme"],
    ["word wrap", "setting:editor.wrap"],
    ["zoom", "setting:scale"],
    ["new window", "setting:open"],
  ])
    assert.ok(first(q).includes(id), `${q}: ${first(q)}`);
});

test("a note as a page: its title, first sentence and headings, without the marks, code or front matter", () => {
  const note = `---
tags: [a]
# not a title
---
# Save results to a file

> [!note] Picture: x
> **Shows:** a dialog. More.

A \`.pbr\` file keeps [[runs|the signals]] of a **run**. It is one file.

## 1. Save a run

\`\`\`sh
# not a heading
\`\`\`

### With {menu}\`Run > Save…\`
`;
  assert.deepEqual(guidePage("guides/save", note), {
    page: "guides/save",
    title: "Save results to a file",
    says: "A .pbr file keeps the signals of a run.",
    headings: ["Save a run", "With Run > Save…"],
  });
  assert.deepEqual(guidePage("a/empty", ""), { page: "a/empty", title: "empty" });
  assert.ok(guidePage("long", `# L\n\n${"word ".repeat(40)}end.`).says!.length <= 80);
});

test("a docs folder's pages: every note but the hub's own files; a heading many pages have is left out", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "guide-"));
  try {
    const put = (p: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
      fs.writeFileSync(path.join(dir, p), text);
    };
    put(".paperboat/hub.toml", "");
    put(".paperboat/notes.md", "# Hidden");
    put("export/keys.json", "{}");
    put("index.md", "# Overview\n\n## Related");
    put("guides/run.md", "# Run a flow\n\n## Stop it\n\n## Related");
    put("guides/save.md", "# Save results\n\n## Related");
    const pages = guidePages(dir);
    assert.deepEqual(pages, [
      { page: "guides/run", title: "Run a flow", headings: ["Stop it"] },
      { page: "guides/save", title: "Save results" },
      { page: "index", title: "Overview" },
    ]);
    const opened: string[] = [];
    const items = guideItems(pages, (p) => opened.push(p));
    assert.deepEqual([items[0].group, enterWord(items[0])], ["Guide", "open"]);
    findItems(indexItems(items), items, "stop it")[0].it.run();
    assert.deepEqual(opened, ["guides/run"]);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
  assert.deepEqual(guidePages(path.join(os.tmpdir(), "no-such-docs")), []);
});
