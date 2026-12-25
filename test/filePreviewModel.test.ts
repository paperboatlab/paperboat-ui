import assert from "node:assert/strict";
import { test } from "node:test";
import { dismissOnEscape, dismissOnPress, type DismissLayer, layerAt } from "../src/dialogs/dismissModel.ts";
import { asText, kindWords, opensHere, readUpTo, showsAs, windowBox, wraps } from "../src/preview/filePreviewModel.ts";

// The file preview's rules: what a file is called and how it shows, how much is read, which files an app keeps, where
// the window sits, and how it takes its turn to close beside a file list.

test("what a file is, in words, and how it shows", () => {
  for (const [path, kind, how] of [
    ["design/lqr.jl", "Julia code", "text"],
    ["notes/balance.md", "Note", "text"],
    ["model/Pendulum.mo", "Modelica model", "text"],
    ["model/Pendulum.fmu", "Compiled model", "none"],
    ["flows/balance.PSF", "Flow", "flow"],
    ["flows/pid.pss", "Subsystem", "flow"],
    ["design/step.png", "Picture", "picture"],
    ["run/clip.mp4", "Video", "none"],
    ["run/out.pbr", "Results", "none"],
    ["stations/rig.pst", "Station", "none"],
    ["README", "File", "text"],
  ] as const) {
    assert.equal(kindWords(path), kind, path);
    assert.equal(showsAs(path), how, path);
  }
  assert.equal(wraps("notes/balance.md"), true);
  assert.equal(wraps("design/lqr.jl"), false);
});

test("bytes that are no text are not shown as text", () => {
  assert.equal(asText(new TextEncoder().encode("K = 1 # ő")), "K = 1 # ő");
  assert.equal(asText(new Uint8Array([104, 0, 105])), null, "a NUL");
  assert.equal(asText(new Uint8Array([0xff, 0xfe, 0x41])), null, "no UTF-8");
});

test("a very large file is left unread", async () => {
  const said = await readUpTo(new Response("abc", { headers: { "content-length": "3000000" } }), 100);
  assert.equal(said, null, "the server says it is");
  let pulled = 0;
  const endless = new ReadableStream({
    pull(c) {
      pulled++;
      c.enqueue(new Uint8Array(40));
    },
  });
  assert.equal(await readUpTo(new Response(endless), 100), null, "it turns out to be");
  assert.ok(pulled < 6, `it stops reading there (${pulled})`);
  assert.deepEqual(await readUpTo(new Response("abc"), 100), new Uint8Array([97, 98, 99]));
});

test("an app keeps the files its own manifest names", () => {
  const apps = [{ name: "simplicial", label: "Simplicial", opens: ["psf", "pst"], views: ["pbr"] }];
  assert.equal(opensHere("a/b.psf", apps, "simplicial"), true);
  assert.equal(opensHere("a/out.pbr", apps, "simplicial"), true);
  assert.equal(opensHere("a/step.png", apps, "simplicial"), false, "no app's: the window shows it");
  assert.equal(opensHere("a/step.png", [], "simplicial"), true, "no list yet");
});

test("the window: 70 % of the free room, 480 to 760 by 320 to 640, 24 px or more from the edges", () => {
  const room = (w: number, h: number) => ({ x: 0, y: 40, w, h });
  assert.deepEqual(windowBox(room(1000, 800)), { x: 150, y: 160, w: 700, h: 560 });
  assert.deepEqual(windowBox(room(2000, 1200)), { x: 620, y: 320, w: 760, h: 640 }, "no wider, no higher");
  assert.deepEqual(windowBox(room(600, 400)), { x: 60, y: 80, w: 480, h: 320 }, "no smaller");
  assert.deepEqual(windowBox(room(400, 300)), { x: 24, y: 64, w: 352, h: 252 }, "but where there isn't room");
});

test("the window is centred beside the file list, on either side of the view", () => {
  const room = { x: 100, y: 0, w: 1000, h: 600 };
  const left = windowBox(room, { x: 100, y: 0, w: 280, h: 600 });
  const right = windowBox(room, { x: 820, y: 0, w: 280, h: 600 });
  assert.equal(left.x + left.w / 2, 380 + 720 / 2);
  assert.equal(right.x + right.w / 2, 100 + 720 / 2);
  const phone = { x: 0, y: 0, w: 374, h: 700 };
  assert.deepEqual(windowBox(phone, { x: 0, y: 0, w: 272, h: 700 }), windowBox(phone), "too little left: the view");
});

const layer = (name: string, more: Partial<DismissLayer> = {}): DismissLayer => ({
  contains: (t) => t === (name as unknown),
  outside: true,
  escape: true,
  close: () => {},
  ...more,
});
const at = (name: string) => name as unknown as EventTarget;

test("a file list opened after the window goes beneath it: Escape closes the window first", () => {
  const open = [layer("window", { over: true })];
  open.splice(layerAt(open, true), 0, layer("list"));
  assert.equal(open[1].over, true, "the window is on top");
  assert.equal(dismissOnEscape(open), 1);
  assert.deepEqual(dismissOnPress(open, at("window")), [], "a press in the window is none outside the list");
  assert.equal(layerAt([layer("menu")], true), 1, "with no window, on top as any other");
});

test("a press the window doesn't count leaves it, and still closes what is under it", () => {
  const open = [layer("list"), layer("window", { over: true, counts: (t) => t === at("view") })];
  assert.deepEqual(dismissOnPress(open, at("bar")), [0]);
  assert.deepEqual(dismissOnPress(open, at("view")), [1, 0]);
});
