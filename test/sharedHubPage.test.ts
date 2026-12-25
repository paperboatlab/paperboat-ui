// What a page of a shared hub asks of the hub itself (paperboat-ui#668): what it holds, and to sign out.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html>", { url: "https://hub.example/h/alpha/julix/" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
const out = path.join(import.meta.dirname, "../node_modules/.cache/shared-hub-page-test.mjs");
await build({
  stdin: {
    contents: 'export { sharedHubPage } from "./src/workspace/SharedHub.tsx";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const { sharedHubPage } = (await import(pathToFileURL(out).href)) as typeof import("../src/workspace/SharedHub.tsx");

test("sign out posts to the hub the page is of, also as File › Sign out of shared hub", () => {
  const sent: string[] = [];
  dom.window.HTMLFormElement.prototype.submit = function () {
    sent.push(`${this.method} ${this.action} ${this.isConnected}`);
  };
  // the hub's address, with and without its last slash, and the way to it from the app's page
  for (const base of ["/h/alpha/", "/h/alpha", "../"]) sharedHubPage(base).signOut();
  const { signOutCommand } = sharedHubPage("/h/alpha/");
  signOutCommand.run?.();
  assert.deepEqual(sent, Array(4).fill("post https://hub.example/h/alpha/auth/sign-out true"));
  assert.deepEqual(
    [signOutCommand.id, signOutCommand.label, signOutCommand.menu, signOutCommand.group],
    ["file.signOut", "Sign out of shared hub", "file", "session"],
  );
});

test("what the hub holds, and what a guest's search finds, come from the Paperboat that shares it; a refusal is an error", async () => {
  const asked: string[] = [];
  let ok = true;
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    return ok
      ? Response.json(url.endsWith("/list") ? { rows: ["a row"] } : { recent: [] })
      : new Response("", { status: 401, statusText: "Unauthorized" });
  }) as typeof fetch;
  const { hubData, list } = sharedHubPage("/h/alpha/");
  assert.deepEqual(await hubData(), { recent: [] });
  assert.deepEqual(await list(), ["a row"]);
  ok = false;
  for (const ask of [hubData, list]) await assert.rejects(ask(), /^Error: 401 Unauthorized$/);
  const at = (what: string) => `/h/alpha/api/launcher/${what}`;
  assert.deepEqual(asked, [at("overview"), at("list"), at("overview"), at("list")]);
});
