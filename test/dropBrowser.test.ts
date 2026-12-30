import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// Files and folders dropped into the tree from outside (demo/drop.tsx), in Chromium, by the browser's own drag of
// files of this computer (DevTools' Input.dispatchDragEvent): the folder under the pointer takes them, a closed one
// opens under a held drag, a name that is there gets the next free one, a folder comes with all it holds, one message
// with Undo, progress with Stop, refusals by name, nothing where nothing may be written, and a drop elsewhere leaves
// the page as it was. DROP_SHOTS=<dir> saves screenshots, light and dark. Skipped where no Chromium is installed.

let page: Chromium, url: string, from: string, server: Server;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

/** A file of this computer to drop, `size` bytes. */
const made = (path: string, size = 100) => {
  const at = join(from, path);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, "x".repeat(size));
  return at;
};

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("drop-in-tree", { width: 760, height: 560 });
  await page.resize(760, 560); // the viewport itself: a window's size takes its frame off
  await page.bundle("demo/drop.tsx");
  from = join(page.dir, "outside");
  // served as an app's page is: a browser won't read a dropped folder for a file: page
  const types: Record<string, string> = { html: "text/html", js: "text/javascript", css: "text/css" };
  server = createServer((q, r) => {
    const file = basename(new URL(q.url!, "http://x").pathname) || "page.html";
    try {
      const body = readFileSync(join(page.dir, file));
      r.setHeader("content-type", types[file.split(".").pop()!] ?? "application/octet-stream");
      r.end(body);
    } catch {
      r.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/page.html`;
});
after(async () => {
  server?.closeAllConnections();
  server?.close();
  await page?.close();
});

const ev = <T>(expression: string) => page.ev<T>(expression);
const open = async (query = "") => {
  await page.navigate(`${url}${query}`);
  await page.until('document.querySelectorAll("[role=treeitem]").length');
  await ev("document.fonts.ready.then(() => true)");
};
const row = (p: string) => `document.querySelector('[role=treeitem][data-path="${p}"]')`;
const paths = () => ev<string[]>(`[...document.querySelectorAll("[role=treeitem]")].map((r) => r.dataset.path)`);
const chosen = () =>
  ev<string[]>(`[...document.querySelectorAll("[role=treeitem][aria-selected=true]")].map((r) => r.dataset.path)`);
const lit = () =>
  ev<string[]>(`[
    ...[...document.querySelectorAll(".file-row.drop-target")].map((r) => r.dataset.path),
    ...(document.querySelector(".files-tree.drop-root") ? ["(top)"] : []),
  ]`);
const toasts = () =>
  ev<string[]>(
    `[...document.querySelectorAll(".toast .toast-text")].map((t) => [...t.children].map((c) => c.textContent).join(" | "))`,
  );
const toast = (start: string) =>
  page.until(
    `[...document.querySelectorAll(".toast-text b")].some((b) => b.textContent.startsWith(${JSON.stringify(start)}))`,
  );
const press = (label: string) =>
  ev(
    `([...document.querySelectorAll(".toast button")].find((b) => b.textContent === ${JSON.stringify(label)}).click(), true)`,
  );
/** A screenshot once what glides in has arrived. */
const shot = async (name: string) => {
  await page.settle();
  page.save("DROP_SHOTS", name, await page.shot());
};
const written = () => ev<string[]>("window.written.slice()");
/** What the browser is told of the drag, after all the page's own listeners: whether it was taken over, and the effect.
 *  A drag DevTools carries never takes a page to the file, so this is what tells. */
const hear = () =>
  ev(`(() => {
    window.heard = [];
    for (const type of ["dragover", "drop"])
      addEventListener(type, (e) => window.heard.push(type + " " + e.defaultPrevented + " " + e.dataTransfer.dropEffect));
    return true;
  })()`);
const heard = () => ev<string[]>("[...new Set(window.heard)]");

type Drag = { files: string[] };
const at = async (element: string) => {
  const [x, y] = await ev<[number, number]>(
    `(() => { const r = ${element}.getBoundingClientRect(); return [r.x + 60, r.y + r.height / 2]; })()`,
  );
  return { x, y };
};
const drag = async (type: string, where: { x: number; y: number }, data: Drag) => {
  await page.send("Input.dispatchDragEvent", {
    type,
    ...where,
    data: { items: [], files: data.files, dragOperationsMask: 1 },
  });
  await sleep(30);
};
/** Carries the files over `element` and lets go there. */
const drop = async (files: string[], element: string) => {
  const where = await at(element);
  await drag("dragEnter", where, { files });
  await drag("dragOver", where, { files });
  await drag("drop", where, { files });
};
/** Below the last row, inside the tree. */
const BELOW = `({ getBoundingClientRect: () => { const r = document.querySelector(".files-tree").getBoundingClientRect(); return { x: r.x, y: r.bottom - 20, height: 8 }; } })`;

test("a file dropped on a folder is copied into it, chosen, told once, and Undo takes it away", options, async () => {
  await open();
  const file = made("one/motor.stl", 300);
  const where = await at(row("meshes"));
  await drag("dragEnter", where, { files: [file] });
  await drag("dragOver", where, { files: [file] });
  assert.deepEqual(await lit(), ["meshes"], "the folder under the pointer lights");
  await shot("over-folder-light");
  await drag("drop", where, { files: [file] });
  await toast("motor 2.stl added");
  assert.deepEqual(await written(), ["meshes/motor 2.stl 300"], "the name that is there is kept");
  assert.deepEqual(await toasts(), ["motor 2.stl added to meshes"]);
  assert.ok(await page.until(`${row("meshes/motor 2.stl")}?.getAttribute("aria-selected") === "true"`));
  assert.deepEqual(await chosen(), ["meshes/motor 2.stl"]);
  assert.deepEqual(await lit(), []);
  await shot("added-light");
  await press("Undo");
  await toast("Moved motor 2.stl to the trash");
  assert.ok(!(await paths()).includes("meshes/motor 2.stl"));
  // Ctrl Shift Z in Files brings it back, Ctrl Z takes it away
  await ev(`(${row("meshes")}.focus(), true)`);
  await page.key("z", 2 | 8);
  await page.until(`!!${row("meshes/motor 2.stl")}`);
  await page.key("z", 2);
  await page.until(`!${row("meshes/motor 2.stl")}`);
  assert.ok(!(await paths()).includes("meshes/motor 2.stl"));
});

test("several files on a file's row go to its folder, and below the rows to the top", options, async () => {
  await open();
  await ev(`(${row("meshes")}.click(), true)`);
  const three = [made("three/a.png"), made("three/b.md"), made("three/README.md")];
  await drop(three, row("meshes/motor.stl"));
  await toast("3 files added");
  assert.deepEqual(await toasts(), ["3 files added to meshes"]);
  assert.deepEqual((await chosen()).sort(), ["meshes/README.md", "meshes/a.png", "meshes/b.md"]);
  await open();
  const where = await at(BELOW);
  await drag("dragEnter", where, { files: three });
  await drag("dragOver", where, { files: three });
  assert.deepEqual(await lit(), ["(top)"]);
  await shot("over-top-light");
  await drag("drop", where, { files: three });
  await toast("3 files added");
  assert.deepEqual(await toasts(), ["3 files added to Furuta Lab"]);
  assert.deepEqual((await written()).sort(), ["README 2.md 100", "a.png 100", "b.md 100"]);
});

test("a drop on a model that is one file, or in it, goes to the folder the file is in", options, async () => {
  for (const [n, over] of ["models/Furuta.mo", "models/Furuta.mo#Parts"].entries()) {
    await open("?model");
    // unfolded, so that what is in it can be dropped on
    for (const folder of ["models", "models/Furuta.mo"]) {
      await page.until(`!!${row(folder)}`);
      if ((await ev<string>(`${row(folder)}.getAttribute("aria-expanded")`)) === "false")
        await ev(`(${row(folder)}.click(), true)`);
    }
    await page.until(`!!${row(over)}`);
    const file = [made(`model/${n}.png`)];
    const where = await at(row(over));
    await drag("dragEnter", where, { files: file });
    await drag("dragOver", where, { files: file });
    assert.deepEqual(await lit(), ["models"]);
    await drag("drop", where, { files: file });
    await toast("1 file added");
    assert.deepEqual(await written(), [`models/${n}.png 100`]);
  }
});

test("files a listing brings in two goes are all chosen", options, async () => {
  await open("?lag");
  await drop([made("late/a.png"), made("late/b.png"), made("late/c.png")], row("meshes"));
  await toast("3 files added");
  await page.until(`document.querySelectorAll("[role=treeitem][aria-selected=true]").length === 3`);
  assert.deepEqual(await chosen(), ["meshes/a.png", "meshes/b.png", "meshes/c.png"]);
});

test(
  "a folder comes with all it holds: more than a batch of files, a folder in it, an empty one",
  options,
  async () => {
    await open();
    for (let i = 0; i < 130; i++) made(`folder/meshes/part-${String(i).padStart(3, "0")}.stl`, 10);
    made("folder/meshes/drawings/base.png", 20);
    mkdirSync(join(from, "folder/meshes/empty"), { recursive: true });
    await drop([join(from, "folder/meshes")], BELOW);
    await toast("meshes 2 added");
    assert.deepEqual(await toasts(), ["meshes 2 added to Furuta Lab"]);
    const got = await written();
    assert.equal(got.filter((p) => p.endsWith(" 10")).length, 130);
    assert.ok(got.includes("meshes 2/drawings/base.png 20"));
    assert.ok(got.includes("meshes 2/empty/"), "the empty folder too");
    assert.deepEqual(await chosen(), ["meshes 2"]);
    await press("Undo");
    await toast("Moved meshes 2 to the trash");
    assert.ok(!(await paths()).includes("meshes 2"));
  },
);

test("a closed folder opens under a drag held over it, and takes what is let go", options, async () => {
  await open();
  const file = made("held/rig.png", 40);
  assert.ok(!(await paths()).includes("notes/swing-up.md"), "notes starts shut");
  const where = await at(row("notes"));
  await drag("dragEnter", where, { files: [file] });
  await drag("dragOver", where, { files: [file] });
  await sleep(300);
  assert.ok(!(await paths()).includes("notes/swing-up.md"), "not at once");
  await sleep(700);
  assert.ok((await paths()).includes("notes/swing-up.md"), "open after a moment");
  await shot("held-open-light");
  const inside = await at(row("notes/swing-up.md"));
  await drag("dragOver", inside, { files: [file] });
  assert.deepEqual(await lit(), ["notes"]);
  await drag("drop", inside, { files: [file] });
  await toast("rig.png added");
  assert.deepEqual(await written(), ["notes/rig.png 40"]);
});

test("a long drop shows how far it is and Stop ends it, with nothing half written", options, async () => {
  await open("?slow");
  await drop([made("slow/motor-run.pbr", 4_000_000)], row("meshes"));
  await toast("Adding motor-run.pbr to meshes");
  await page.until(`/of 4 MB/.test(document.querySelector(".toast-text small")?.textContent ?? "")`);
  await shot("progress-light");
  await press("Stop");
  await toast("Stopped adding");
  await sleep(800);
  assert.deepEqual(await toasts(), ["Stopped adding motor-run.pbr | nothing was added"], "still there");
  assert.deepEqual(await written(), []);
  assert.ok(!(await paths()).includes("meshes/motor-run.pbr"));
});

test("a file the server refuses is said by name, and the others still come", options, async () => {
  await open("?full");
  await drop([made("full/big-scan.stl"), made("full/gains.md")], row("meshes"));
  await toast("Couldn't add big-scan.stl");
  await toast("gains.md added");
  assert.deepEqual((await toasts()).sort(), [
    "Couldn't add big-scan.stl | the disk is full",
    "gains.md added to meshes",
  ]);
  assert.deepEqual(await written(), ["meshes/gains.md 100"]);
  await shot("refused-light");
});

/** Whether `element` takes a drag of a file that has only just come onto it (`dragenter`, before any `dragover`). */
const takenOnEnter = (element: string) =>
  ev<boolean>(`(() => {
    const data = new DataTransfer();
    data.items.add(new File(["x"], "a.png"));
    return !${element}.dispatchEvent(new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: data }));
  })()`);
const TREE = `document.querySelector(".files-tree")`;

// A file manager keeps the last answer it got until the pointer moves again, and a row a drag has only come onto has
// answered `dragenter` alone: unanswered, a drop let go right there is lost (seen with a real drag; DevTools' own drag
// fills the answer in).
test("what takes a drop says so as the drag comes onto it, not only as it moves over it", options, async () => {
  await open();
  for (const element of [row("meshes"), row("README.md"), TREE]) assert.ok(await takenOnEnter(element), element);
  await open("?readonly");
  for (const element of [row("meshes"), TREE]) assert.ok(!(await takenOnEnter(element)), element);
});

test("where nothing may be written nothing lights and nothing is taken", options, async () => {
  await open("?readonly");
  const file = made("no/a.png");
  const where = await at(row("meshes"));
  await hear();
  await drag("dragEnter", where, { files: [file] });
  await drag("dragOver", where, { files: [file] });
  assert.deepEqual(await lit(), []);
  await drag("drop", where, { files: [file] });
  await sleep(300);
  assert.deepEqual(await heard(), ["dragover true none"], "the pointer says no, and nothing is let go");
  assert.deepEqual(await written(), []);
});

test("a drop elsewhere in the window leaves the page as it is", options, async () => {
  await open();
  const file = made("else/a.png");
  await hear();
  await drop([file], `document.querySelector("#elsewhere")`);
  await sleep(300);
  assert.deepEqual(await heard(), ["dragover true none"], "refused, so the browser doesn't open the file");
  assert.deepEqual(await written(), []);
});

test("in the dark", options, async () => {
  await open("?theme=dark");
  const where = await at(row("meshes"));
  const files = [made("dark/a.png")];
  await drag("dragEnter", where, { files });
  await drag("dragOver", where, { files });
  await shot("over-folder-dark");
  await drag("drop", where, { files });
  await toast("a.png added");
  await shot("added-dark");
});
