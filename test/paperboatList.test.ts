// Paperboat's list in a page (src/commands/usePaperboatList.ts), driven in jsdom with a server that answers when told: asked
// once as the page opens and again on list.changed, never by the search; the last answer asked for is the one kept.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import type { ListRow } from "../src/commands/listItems.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const { usePaperboatList } = await import("../src/commands/usePaperboatList.ts");

const list = (...names: string[]) => names.map((n) => ({ id: `app:${n}`, kind: "app", label: n, installed: true }));
const CHANGED = { type: "runtime", event: { event: "list.changed" } };

async function open() {
  const asked: { ok: (r: unknown) => void; no: (e: Error) => void }[] = [];
  const read = () => new Promise<unknown>((ok, no) => asked.push({ ok, no }));
  const heard = new Set<(e: unknown) => void>();
  const listen = (on: (e: unknown) => void) => {
    heard.add(on);
    return () => void heard.delete(on);
  };
  let rows: ListRow[] = [];
  function Page({ searching }: { searching: boolean }) {
    // `read` is another function at each render, as a page's is
    rows = usePaperboatList(() => read(), listen, searching).rows;
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  const search = (searching: boolean) => act(async () => root.render(h(Page, { searching })));
  await search(false);
  return {
    asked,
    heard,
    search,
    names: () => rows.map((r) => r.label),
    tell: (e: unknown) => act(async () => heard.forEach((on) => on(e))),
    answer: (n: number, said: unknown) => act(async () => asked[n].ok(said)),
    fail: (n: number) => act(async () => asked[n].no(Error("no answer"))),
    close: () => act(async () => root.unmount()),
  };
}

test("asked once as the page opens, not when the search opens, and again when Paperboat says it changed", async () => {
  const p = await open();
  assert.equal(p.asked.length, 1);
  await p.answer(0, list("a"));
  assert.deepEqual(p.names(), ["a"]);
  await p.search(true);
  await p.search(false);
  await p.search(true);
  await p.tell({ type: "runtime", event: { event: "runtime.started" } });
  await p.tell(null);
  assert.equal(p.asked.length, 1);
  await p.tell(CHANGED);
  assert.equal(p.asked.length, 2);
  assert.deepEqual(p.names(), ["a"], "the rows stay while it is read again");
  await p.answer(1, list("a", "b"));
  assert.deepEqual(p.names(), ["a", "b"]);
  await p.close();
  assert.equal(p.heard.size, 0);
});

test("an answer that comes late does not replace a newer one, and a failure keeps the rows", async () => {
  const p = await open();
  await p.tell(CHANGED);
  await p.answer(1, list("new"));
  await p.answer(0, list("old"));
  assert.deepEqual(p.names(), ["new"]);
  await p.tell(CHANGED);
  await p.fail(2);
  assert.deepEqual(p.names(), ["new"]);
  await p.close();
});

test("a Paperboat that has no list: no rows, no error, and one more try each time the search opens", async () => {
  const p = await open();
  await p.answer(0, { error: "no command 'list' · paperboat help lists them", msg: "paperboat.msg.no-command" });
  assert.deepEqual(p.names(), []);
  await p.search(true);
  assert.equal(p.asked.length, 2);
  await p.answer(1, list("a"));
  await p.search(false);
  await p.search(true);
  assert.equal(p.asked.length, 2, "it has answered: from here on only list.changed asks");
  assert.deepEqual(p.names(), ["a"]);
  await p.close();
});

test("a search opened before an answer is there waits for it, and asks again only when none came", async () => {
  const p = await open();
  await p.search(true);
  await p.search(false);
  await p.search(true);
  assert.equal(p.asked.length, 1);
  await p.answer(0, list("a"));
  assert.deepEqual(p.names(), ["a"]);
  await p.close();
  const q = await open();
  await q.fail(0);
  await q.search(true);
  assert.equal(q.asked.length, 2);
  await q.close();
});
