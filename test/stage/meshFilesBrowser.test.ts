// Mesh files in Chromium (meshFiles.page.ts), read by mesh-worker.js as an app's build makes it: every kind, the
// pictures, a large file with the page still running, files that never end, that name the network or hold a picture of
// gigabytes. MESH_TIMES=1 prints how long the large file took. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { deflateSync } from "node:zlib";
import * as esbuild from "esbuild";
import { meshWorker } from "../../src/stage/build.js";
import { type Chromium, NO_CHROMIUM, openChromium } from "../browser.ts";
import { ARM, meshSamples } from "../fixtures/meshSamples.ts";

type Answer = {
  ms: number;
  triangles?: number;
  looks?: [string | null, number][];
  height?: number;
  unit?: string | null;
  missing?: string[];
  trouble?: string;
  message?: string;
};
const files = meshSamples();
const says = (name: string) => new TextDecoder().decode(files[name]);
const base64 = (bytes: Uint8Array) => `base64:${Buffer.from(bytes).toString("base64")}`;

let chrome: Chromium;
/** What the page's machine was asked for over the network. */
const heard: string[] = [];
const server = createServer((request, response) => {
  heard.push(request.url!);
  response.setHeader("access-control-allow-origin", "*").end("x");
});
let away = "";
const read = (name: string, given: Record<string, string | null> = {}, worker = "") =>
  chrome.ev<Answer>(`window.read(${[name, given, worker].map((a) => JSON.stringify(a)).join(", ")})`);

const options = { skip: NO_CHROMIUM, timeout: 60_000 };
if (!NO_CHROMIUM) {
  before(async () => {
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    away = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    chrome = await openChromium("mesh-files", { args: ["--allow-file-access-from-files"] });
    await meshWorker({ esbuild, outfile: join(chrome.dir, "mesh-worker.js") });
    await chrome.navigate(await chrome.bundle("test/stage/meshFiles.page.ts"));
  });
  after(async () => {
    await chrome?.close();
    server.close();
  });
}

test("every kind of mesh file, its colours and pictures", options, async () => {
  for (const name of ["arm.stl", "arm-text.stl", "arm.ply", "arm-text.ply", "arm.obj", "arm.glb", "arm.gltf"]) {
    const mesh = await read(name);
    assert.equal(mesh.triangles, ARM.triangles, `${name}: ${mesh.message}`);
    assert.deepEqual(mesh.missing, []);
    assert.ok(Math.abs(mesh.height! - (mesh.unit === "m" ? 0.006 : 6)) < 1e-6);
  }
  assert.deepEqual((await read("arm.obj")).looks, [
    ["#2a6fdb", 0],
    ["#ffffff", 8],
  ]);
  assert.deepEqual((await read("arm.glb")).looks, [["#ffffff", 8]]);
  await read("arm.gltf");
  assert.deepEqual(await chrome.ev("window.asked"), [["arm.gltf"], ["arm.bin", "arm.gltf"], ["wood.png", "arm.gltf"]]);
});

test("the app says no: the shape without its picture, or a sentence", options, async () => {
  const plain = await read("arm.gltf", { "wood.png": null });
  assert.deepEqual([plain.triangles, plain.missing], [ARM.triangles, ["wood.png"]]);
  assert.equal((await read("arm.gltf", { "arm.bin": null })).message, "arm.gltf needs arm.bin, which isn't there.");
  assert.equal((await read("arm.stl", { "arm.stl": null })).message, "arm.stl isn't there.");
  // a file the mesh file names, refused by its size: said, not taken for one that isn't there
  assert.equal(
    (await read("arm.gltf", { "arm.bin": "250 MB" })).message,
    "arm.bin is too large to show: 250 MB, and the limit is 200 MB.",
  );
  // not a picture at all
  assert.deepEqual((await read("arm.gltf", { "wood.png": "no picture" })).missing, ["wood.png"]);
});

test("a file of 360,000 triangles, with the page still running", options, async () => {
  const ball = await read("ball.stl");
  assert.equal(ball.triangles, 360_000, ball.message);
  const longest = await chrome.ev<number>("window.longest");
  if (process.env.MESH_TIMES)
    console.log(`read in ${Math.round(ball.ms)} ms, the page still for ${Math.round(longest)}`);
  assert.ok(longest < 500, `the page stood still for ${longest} ms`);
});

test("a file that never ends is stopped, and the next one is read", options, async () => {
  await chrome.ev("window.limitSeconds(2)");
  // STLLoader looks from each "solid" to the end of the file for an "endsolid"
  const endless = `solid a\nendsolid a\n${"solid ".repeat(4_000_000)}`;
  await chrome.ev(`window.endless = "solid a\\nendsolid a\\n" + "solid ".repeat(4_000_000), null`);
  assert.ok(endless.length < 30e6, "well under the limit");
  const [slow, next] = await chrome.ev<Answer[]>(
    `(async () => { const slow = window.read("a.stl", { "a.stl": window.endless }); const first = await slow; return [first, await window.read("arm.stl")]; })()`,
  );
  assert.deepEqual([slow!.trouble, slow!.message], ["slow", "a.stl took longer than 2 seconds to read."]);
  const longest = await chrome.ev<number>("window.longest");
  assert.ok(longest < 500, `the page stood still for ${longest} ms`);
  assert.equal(next!.triangles, ARM.triangles);
  await chrome.ev("window.limitSeconds(60)");
});

test("a mesh file loads nothing from the network, whatever it names", options, async () => {
  const gltf = says("arm.gltf");
  await read("arm.gltf", { "arm.gltf": gltf.replace("wood.png", `${away}/picture`) });
  await read("arm.gltf", { "arm.gltf": gltf.replace("arm.bin", `${away}/numbers`) });
  await read("arm.obj", { "arm.obj": says("arm.obj").replace("arm.mtl", `${away}/materials`) });
  await read("arm.obj", { "arm.mtl": says("arm.mtl").replace("wood.png", `${away}/picture`) });
  const drawn = `<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><image href="${away}/drawn" width="9" height="9"/></svg>`;
  await read("arm.gltf", { "wood.png": drawn });
  await read("arm.gltf", {
    "arm.gltf": gltf.replace("wood.png", `data:image/svg+xml;base64,${Buffer.from(drawn).toString("base64")}`),
  });
  // and should a loader try all the same, the worker has no way out
  await esbuild.build({
    stdin: {
      contents: `import "./src/stage/mesh/worker.ts";
        fetch("${away}/out").then(() => postMessage("out"), () => postMessage("held"));`,
      resolveDir: resolve("."),
    },
    bundle: true,
    outfile: join(chrome.dir, "leak.js"),
    logLevel: "silent",
  });
  const held = await chrome.ev(
    `new Promise((r) => { new Worker(new URL("leak.js", location.href)).onmessage = (e) => r(e.data); })`,
  );
  assert.equal(held, "held");
  assert.deepEqual(heard, []);
  await chrome.ev(`fetch("${away}/page").then(() => null)`);
  assert.deepEqual(heard, ["/page"], "the page itself could");
});

test("a small picture file of gigabytes is left out", options, async () => {
  const side = 24_000; // one bit a pixel here, 2.3 GB as an image
  const big = (v: number) => Buffer.from([v >>> 24, v >>> 16, v >>> 8, v]);
  const chunk = (kind: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(kind), data]);
    let crc = -1;
    for (const v of body) {
      crc ^= v;
      for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    return Buffer.concat([big(data.length), body, big(~crc)]);
  };
  const bomb = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", Buffer.concat([big(side), big(side), Buffer.from([1, 0, 0, 0, 0])])),
    chunk("IDAT", deflateSync(Buffer.alloc((side / 8 + 1) * side))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  assert.ok(bomb.length < 200_000);
  const mesh = await read("arm.gltf", { "wood.png": base64(bomb) });
  assert.deepEqual([mesh.triangles, mesh.missing], [ARM.triangles, ["wood.png"]]);
});

test("a page with no mesh-worker.js beside it says so for each file, and goes on", options, async () => {
  for (const _ of [1, 2])
    assert.equal((await read("arm.stl", {}, "not-there.js")).message, "3D files can't be read in this window.");
});
