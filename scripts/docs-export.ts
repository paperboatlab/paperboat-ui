// npm run docs:export [-- --check]: the kit's own export for the platform's docs (docs/export.md): the commands and keys
// every app gets from the kit, every app's settings, and the kit's messages, in docs/export/. --check: fails when a
// file differs from what the code makes now (CI), and writes nothing.
import fs from "node:fs";
import { fileMenu } from "../src/workspace/workspace.ts";
import { hubCommands } from "../src/workspace/switch.ts";
import { focusCommand } from "../src/focusMode.ts";
import { keepCommand } from "../src/editor/tabs.ts";
import { editorKeyCommands } from "../src/editor/settings.ts";
import { helpCommand } from "../src/help.ts";
import { searchCommand } from "../src/commands.ts";
import { KIT_MESSAGES } from "../src/catalogue.ts";
import { docsExport } from "../src/export.ts";

const none = () => {};
const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
const commands = [
  ...fileMenu({ noun: "file", workspace: null, file: false, hubs: true, recent: [], onNew: none, onOpenFile: none, onOpenFolder: none, onConnect: none,
    onSave: none, onSaveAs: none, onCloseFile: none, onCloseWorkspace: none, onSettings: none }),
  ...editorKeyCommands({ keymap: "standard" } as Parameters<typeof editorKeyCommands>[0], none),
  searchCommand(none), ...hubCommands({ onFiles: none, onSwitch: none }), focusCommand({ on: false, onToggle: none }),
  helpCommand(none), keepCommand({ current: null, preview: null }, none),
];
const menus = [{ id: "file", label: "File" }, { id: "edit", label: "Edit" }, { id: "view", label: "View" }, { id: "help", label: "Help" }];
const files = docsExport({ app: "kit", version: pkg.version, commands, menus, ids: [], messages: KIT_MESSAGES });

const dir = new URL("../docs/export/", import.meta.url);
const check = process.argv.includes("--check");
const stale = Object.entries(files).filter(([name, text]) => !fs.existsSync(new URL(name, dir)) || fs.readFileSync(new URL(name, dir), "utf8") !== text);
if (check) {
  if (stale.length) { console.error(`docs/export is stale (${stale.map(([n]) => n).join(", ")}): run npm run docs:export and commit it`); process.exit(1); }
} else {
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(new URL(name, dir), text);
  console.log(`docs/export: ${Object.keys(files).join(", ")}`);
}
