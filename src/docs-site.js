// An app's docs beside its page, what F1 opens with no connection (reader/DocsWindow.tsx): the app's docs folder exported
// by the released Malachite pinned here, the same one for every app. Node only, for an app's build, and no imports but
// Node's; its types are docs-site.d.ts (`@paperboatlab/ui/docs-site`).
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const READER = {
  version: "0.17.0",
  sha256: "0897a247ee1a73533aa962e774ff34c2f73930bdc457971b069cb45672be6126",
};

/** A download that isn't the pinned file: it stops the build wherever it runs. */
class NotThePin extends Error {}

/** The pinned Malachite's folder, in the user's cache: fetched and checked the first time. */
async function pinned() {
  const { version, sha256 } = READER;
  const cache = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "paperboat-docs");
  const dir = path.join(cache, `malachite-${version}-${sha256.slice(0, 16)}`);
  if (fs.existsSync(dir)) return dir;
  const url = `https://github.com/paperboatlab/malachite/releases/download/v${version}/malachite-${version}.tar.gz`;
  let bytes;
  for (let tries = 1; !bytes; tries++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (!res.ok) throw new Error(`it answered ${res.status}`);
      bytes = Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (tries === 3) throw new Error(`can't fetch ${url}: ${e.message}`);
    }
  }
  const got = createHash("sha256").update(bytes).digest("hex");
  if (got !== sha256) throw new NotThePin(`${url} is not the pinned file: its sha256 is ${got}, not ${sha256}`);
  fs.mkdirSync(cache, { recursive: true });
  const unpack = fs.mkdtempSync(path.join(cache, "unpack-"));
  try {
    execFileSync("tar", ["-xzf", "-", "-C", unpack], { input: bytes });
    fs.renameSync(path.join(unpack, `malachite-${version}`), dir);
  } catch (e) {
    if (!fs.existsSync(dir)) throw e; // else another build put it there first
  } finally {
    fs.rmSync(unpack, { recursive: true, force: true });
  }
  return dir;
}

/** The hub `docs` exported into the folder `to` as the docs of `version`: `docs-site.d.ts`. */
export async function docsSite(docs, to, version) {
  let malachite = process.env.MALACHITE;
  if (!malachite) {
    try {
      malachite = await pinned();
    } catch (e) {
      if (e instanceof NotThePin || process.env.CI) throw e;
      console.warn(`This build has no docs (${e.message}). Build again with a connection to get them.`);
      return;
    }
  }
  const cli = path.join(path.resolve(malachite), "server/cli.ts");
  const args = [cli, "hub", "site", docs, to, "--check", "--version", version];
  if (spawnSync(process.execPath, args, { stdio: "inherit" }).status !== 0)
    throw new Error(`${docs} doesn't export: what is wrong is above`);
}
