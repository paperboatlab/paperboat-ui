// A run for browserHarness.test.ts to kill: a browser whose page is busy, held by a test for a minute. It writes its own
// process and the browser's folder into the file `HELD` names.
import { renameSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { openChromium, sleep } from "../browser.ts";

test("holds a browser", async () => {
  const chrome = await openChromium("held");
  await chrome.ev("void setTimeout(() => { for (;;); }, 50)");
  // written beside it and renamed: the test reads the file as soon as it is there
  writeFileSync(`${process.env.HELD}.new`, JSON.stringify({ pid: process.pid, dir: chrome.dir }));
  renameSync(`${process.env.HELD}.new`, process.env.HELD as string);
  // ends by itself, should the run that would kill it be killed first
  await sleep(60_000);
  await chrome.close();
});
