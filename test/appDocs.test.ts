// An app's way into its docs (appDocs.ts), its catalogue's lookups (messages-server.js, the server's too), the docs
// version a build opens and a C++ server's messages header (export/files.js): the behaviour every app shares, once.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { keyWords } from "../src/commands/keys.ts";
import { appDocs } from "../src/help/appDocs.ts";
import { catalogue } from "../src/messages-server.js";
import { cppMessages, docsVersion, runDocsExport } from "../src/export/files.js";
import type { MessageSpec } from "../src/feedback/catalogue.ts";

const MESSAGES = [
  {
    id: "demo.msg.no-file",
    level: "error",
    from: "server",
    title: "no file {path}",
    meaning: "m",
    fix: "f",
    params: { path: "p" },
  },
  {
    id: "demo.msg.saved",
    level: "done",
    from: "page",
    title: "Saved {name}",
    detail: "in {place}",
    meaning: "m",
    fix: "f",
    params: { name: "n", place: "p" },
  },
  {
    id: "demo.msg.save-failed",
    level: "error",
    from: "page",
    title: "Couldn't save",
    detail: "{error}",
    meaning: "m",
    fix: "f",
    params: { error: "e" },
  },
] as const satisfies readonly MessageSpec[];
const IDS = [
  { id: "demo.panel.files", kind: "panel", title: "Files" },
  { id: "demo.dialog.rename", kind: "dialog", title: "Rename" },
] as const;
const DOCS = "https://paperboatlab.org/docs/demo/";

test("catalogue: an entry by its id, and its words said with their values (a server's refusal)", () => {
  const { spec, say } = catalogue(MESSAGES);
  assert.equal(spec("demo.msg.saved")?.level, "done");
  assert.equal(spec("demo.msg.nothing"), undefined);
  assert.deepEqual(say("demo.msg.no-file", { path: "/x" }), { id: "demo.msg.no-file", title: "no file /x" });
  assert.deepEqual(say("demo.msg.saved", { name: "a.md" }), {
    id: "demo.msg.saved",
    title: "Saved a.md",
    detail: "in {place}",
  });
  assert.deepEqual(say("demo.msg.saved", { name: "a.md", place: null }), { id: "demo.msg.saved", title: "Saved a.md" });
  assert.throws(() => say("demo.msg.nothing" as never), /no message demo\.msg\.nothing/);
});

test("appDocs: the ids by name, the docs' version, toasts with Learn more, a server's words, a failure", () => {
  const d = appDocs({ app: "demo", ids: IDS, messages: MESSAGES });
  assert.equal(d.HELP.files, "demo.panel.files");
  assert.equal(d.HELP.rename, "demo.dialog.rename");
  assert.deepEqual(d.docsAt(), { app: "demo", version: "next" });
  assert.equal(d.home(), `${DOCS}next/`);
  d.setVersion("1.2.0");
  assert.equal(d.docsUrl("demo.panel.files"), `${DOCS}1.2.0/help/demo.panel.files.html`);
  assert.deepEqual(d.toast("demo.msg.saved", { name: "a.md", place: "notes" }), {
    title: "Saved a.md",
    detail: "in notes",
    state: "done",
    help: `${DOCS}1.2.0/help/demo.msg.saved.html`,
    msg: "demo.msg.saved",
  });
  // the server filled in the words; the toast keeps them, Learn more from its id
  assert.deepEqual(d.news({ id: "demo.msg.no-file", title: "no file /y" }), {
    title: "no file /y",
    state: "failed",
    help: `${DOCS}1.2.0/help/demo.msg.no-file.html`,
    msg: "demo.msg.no-file",
  });
  assert.equal(d.heard("demo.msg.no-file", "no file /z").help, `${DOCS}1.2.0/help/demo.msg.no-file.html`);
  assert.deepEqual(d.heard("demo.msg.newer", "something new"), { title: "something new", state: "failed" });
  // a failure is its own message; an error that names its message keeps that one's Learn more
  assert.equal(d.failed("demo.msg.save-failed", new Error("disk full")).detail, "disk full");
  assert.equal(d.failed("demo.msg.save-failed", new Error("x")).help, `${DOCS}1.2.0/help/demo.msg.save-failed.html`);
  // of several lines, the first, and Details for all
  const lines = d.failed("demo.msg.save-failed", new Error("the disk refused:\n  full"));
  assert.deepEqual([lines.detail, lines.actions?.map((a) => a.label)], ["the disk refused", ["Details"]]);
  assert.equal(d.failed("demo.msg.save-failed", new Error("disk full")).actions, undefined);
  const said = Object.assign(new Error("no file /q"), {
    help: `${DOCS}1.2.0/help/demo.msg.no-file.html`,
    msg: "demo.msg.no-file",
  });
  assert.deepEqual(
    [d.failed("demo.msg.save-failed", said).help, d.failed("demo.msg.save-failed", said).msg],
    [said.help, said.msg],
  );
  d.setVersion(undefined);
  assert.equal(d.docsAt().version, "next");
});

test("appDocs: on a Mac a message says ⌘ where the catalogue has Ctrl, and elsewhere what the catalogue has", () => {
  const messages = [
    {
      id: "demo.msg.keys",
      level: "done",
      from: "page",
      title: "Ctrl Z brings {name} back",
      detail: "Ctrl Shift Z takes it away; Ctrl+click both. Controls stay",
      meaning: "m",
      fix: "f",
      params: { name: "n" },
    },
  ] as const satisfies readonly MessageSpec[];
  const docs = () => appDocs({ app: "demo", ids: IDS, messages });
  const said = (d: ReturnType<typeof docs>) => {
    const { title, detail } = d.toast("demo.msg.keys", { name: "a.md" });
    return [title, detail];
  };
  const ctrl = ["Ctrl Z brings a.md back", "Ctrl Shift Z takes it away; Ctrl+click both. Controls stay"];
  const mac = ["⌘ Z brings a.md back", "⌘ Shift Z takes it away; ⌘+click both. Controls stay"];
  assert.deepEqual(said(docs()), ctrl);
  Object.assign(globalThis, { window: { paperboatWindow: { platform: "darwin" } } });
  try {
    const d = docs();
    assert.deepEqual(said(d), mac);
    assert.equal(d.say("demo.msg.keys", { name: "a.md" }).title, mac[0]);
    assert.equal(keyWords(mac[1]), mac[1], "words an app changed itself before stay");
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
  assert.equal(messages[0].title, "Ctrl Z brings {name} back", "the catalogue keeps Ctrl, for the docs");
});

test("docsVersion: the package's version at its release's tag, else next", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-version-"));
  const env = { ...process.env };
  try {
    delete process.env.GITHUB_REF_TYPE;
    const git = (...a: string[]) =>
      execFileSync(
        "git",
        ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...a],
        { cwd: root, stdio: "ignore" },
      );
    fs.writeFileSync(path.join(root, "package.json"), '{ "version": "1.2.0" }');
    git("init", "-q");
    git("add", ".");
    git("commit", "-qm", "x");
    assert.equal(docsVersion(root), "next");
    git("tag", "v1.2.0");
    assert.equal(docsVersion(root), "1.2.0");
    assert.equal(docsVersion(root, "1.3.0"), "next");
    Object.assign(process.env, { GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: "v1.3.0" });
    assert.equal(docsVersion(root, "1.3.0"), "1.3.0");
  } finally {
    process.env = env;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a C++ server's header: its server messages and say(); runDocsExport writes it and --check fails when it is stale", async () => {
  const text = cppMessages({ namespace: "demo", source: "src/feedback/messagesModel.ts", messages: MESSAGES });
  assert.match(text, /namespace demo \{/);
  assert.match(text, /\{"demo\.msg\.no-file", "no file \{path\}"\},/);
  assert.doesNotMatch(text, /demo\.msg\.saved/, "the page's own messages stay out");
  assert.match(text, /inline Said say\(std::string_view id, SaidValues values = \{\}\)/);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-export-cpp-"));
  try {
    const entry = `export const files = { "messages.json": ${JSON.stringify(JSON.stringify({ messages: MESSAGES }))} };`;
    const cpp = { file: "server/said.hpp", namespace: "demo", source: "src/feedback/messagesModel.ts" };
    assert.equal(await runDocsExport({ root, entry, cpp, check: true }), 1, "missing");
    assert.equal(await runDocsExport({ root, entry, cpp, check: false }), 0);
    assert.equal(fs.readFileSync(path.join(root, cpp.file), "utf8"), text);
    assert.equal(await runDocsExport({ root, entry, cpp, check: true }), 0);
    fs.appendFileSync(path.join(root, cpp.file), "// edited\n");
    assert.equal(await runDocsExport({ root, entry, cpp, check: true }), 1, "changed");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
