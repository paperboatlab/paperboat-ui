import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// The container engine's toasts in Chromium (demo/engine.tsx: a stand-in sends paperboatd's events through the kit's
// useEngineNotices): each state shows its words, in light and dark; the key makes the machine and its progress shows.
// ENGINE_SHOTS=<dir> also saves a screenshot of each state. Skipped where no Chromium is installed (CHROME names one).

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("engine", { width: 900, height: 560 });
  url = await page.bundle("demo/engine.tsx", { body: "margin:0" });
});
after(() => page?.close());

const titles = () =>
  page.ev<string[]>(
    `[...document.querySelectorAll(".toast")].map((t) => t.querySelector("b, strong, .toast-title")?.textContent ?? t.textContent)`,
  );
const text = () => page.ev<string>(`[...document.querySelectorAll(".toast")].map((t) => t.textContent).join(" | ")`);

const STATES: [string, string, RegExp][] = [
  ["starting", "starting", /Starting Podman/],
  ["failed", "failed", /Podman didn't start.*not enough memory.*podman machine start podman-machine-default/],
  ["missing", "missing", /Podman needs its virtual machine \(a 936 MB download\).*Make the machine/],
  ["missing-terminal", "missing-terminal", /Run paperboat runtime machine init in a terminal/],
  [
    "making&hold",
    "making",
    /Making Podman's virtual machine.*Copying blob 3 of 9|Making Podman's virtual machine.*Looking up/,
  ],
  ["made", "made", /Podman's virtual machine is made/],
  ["not-made", "not-made", /Couldn't make Podman's virtual machine.*unexpected EOF/],
  ["native", "native", /Julia 1.11.9 runs on this computer, not in a container.*docker isn't running/],
  ["pull-failed", "pull-failed", /Couldn't download the Julia 1.11.9 runtime.*server can't be reached/],
  ["emulated", "emulated", /OpenModelica 1.27.1 runs emulated.*amd64 on arm64/],
  ["native-only", "native-only", /Some packages aren't in the container.*numpy/],
];

test("each state of the engine says its words, light and dark", options, async () => {
  for (const theme of ["light", "dark"]) {
    for (const [state, name, words] of STATES) {
      await page.navigate(`${url}?state=${state}&theme=${theme}`);
      assert.ok(await page.until(`document.querySelectorAll(".toast").length`), `${state}: no toast`);
      if (name === "making") await page.until(`document.body.textContent.includes("Looking up")`, 40, 100);
      await page.settle();
      assert.match(await text(), words, `${state} in ${theme}`);
      page.save("ENGINE_SHOTS", `engine-${name}-${theme}`, await page.shot());
    }
  }
});

test("starting goes when the engine has started", options, async () => {
  await page.navigate(`${url}?state=starting&theme=light`);
  await page.until(`document.querySelectorAll(".toast").length`);
  await page.ev(`(window).__send?.({ event: "engine.started", engine: "podman", machine: "m" })`);
  assert.ok(await page.until(`document.querySelectorAll(".toast").length === 0`, 40, 100), "the toast stays");
  assert.deepEqual(await titles(), []);
});
