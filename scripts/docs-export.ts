// npm run docs:export [-- --check]: the kit's own export for the platform's docs (docs/export.md): the commands and keys
// every app gets from the kit, every app's settings, and the kit's messages, in docs/export/. --check: fails when a
// file differs from what the code makes now, is missing or is left over (CI), and writes nothing (src/export/files.js).
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { fileMenu } from "../src/workspace/workspaceModel.ts";
import { hubCommands } from "../src/workspace/switch.ts";
import { focusCommand } from "../src/layout/focusMode.ts";
import { keepCommand } from "../src/editor/tabs.ts";
import { editorKeyCommands } from "../src/editor/settings.ts";
import { helpCommand } from "../src/help/helpModel.ts";
import { searchCommand } from "../src/commands/commands.ts";
import { screenshotCommands } from "../src/annotate/screenshotModel.ts";
import { KIT_MESSAGES } from "../src/feedback/catalogue.ts";
import { docsExport } from "../src/export/docs.ts";
import { writeExport } from "../src/export/files.js";

const none = () => {};
const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
const commands = [
  ...fileMenu({
    noun: "file",
    workspace: null,
    file: false,
    hubs: true,
    recent: [],
    onNew: none,
    onOpenFile: none,
    onOpenFolder: none,
    onConnect: none,
    onSave: none,
    onSaveAs: none,
    onCloseFile: none,
    onCloseWorkspace: none,
    onSettings: none,
  }),
  ...editorKeyCommands({ keymap: "standard" } as Parameters<typeof editorKeyCommands>[0], none),
  searchCommand(none),
  ...hubCommands({ onFiles: none, onSwitch: none }),
  focusCommand({ on: false, onToggle: none }),
  ...screenshotCommands({ onAnnotate: none, onCopy: none, onRetake: none }),
  helpCommand(none),
  keepCommand({ current: null, preview: null }, none),
];
const menus = [
  { id: "file", label: "File" },
  { id: "edit", label: "Edit" },
  { id: "view", label: "View" },
  { id: "help", label: "Help" },
];
const files = docsExport({
  app: "kit",
  version: pkg.version,
  commands,
  menus,
  ids: [],
  messages: KIT_MESSAGES,
  preview: true,
});

process.exit(
  writeExport(fileURLToPath(new URL("../docs/export/", import.meta.url)), files, process.argv.includes("--check")),
);
