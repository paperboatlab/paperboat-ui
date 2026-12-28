import { test } from "node:test";
import assert from "node:assert/strict";
import { hubView, sharedHubBase, type HubView } from "../src/workspace/hubView.ts";

const hub: HubView = {
  id: "alpha",
  name: "Shared Lab",
  apps: [
    { name: "malachite", label: "Malachite", opens: ["md"] },
    { name: "julix", label: "Julix", opens: ["jl"] },
    { name: "simplicial", label: "Simplicial", opens: ["psf"] },
  ],
  scripts: ["src/one.jl"],
  people: [
    { actor: "a", name: "Sam", color: 1, document: "notes/Test #1.md", state: "away" },
    { actor: "a", name: "Sam", color: 1, document: "src/one.jl", state: "here" },
    { actor: "b", name: "Sam", color: 3, state: "away" },
  ],
};
test("use one disc per identity and retain each visible location", () => {
  const view = hubView(hub, "julix", "/h/alpha/");
  assert.deepEqual(
    view.visible.map((d) => d.id),
    ["a", "b"],
  );
  assert.equal(view.visible[0].state, "here");
  assert.equal(view.files["src/one.jl"][0].color, view.visible[0].color);
  assert.equal(view.files["notes/Test #1.md"][0].id, "a");
  assert.equal(view.entries[2].place, "In the hub");
});
test("switch within the same hub and only route granted Julia scripts", () => {
  const view = hubView(hub, "julix", "/h/alpha/");
  assert.deepEqual(
    view.targets.map((t) => t.kind === "app" && t.url),
    ["/h/alpha/malachite/", "/h/alpha/simplicial/"],
  );
  assert.equal(view.destination("src/one.jl"), undefined);
  assert.equal(view.destination("notes/Test #1.md"), "/h/alpha/malachite/?open=notes%2FTest%20%231.md");
  assert.equal(view.destination("a.psf"), "/h/alpha/simplicial/?open=a.psf");
  const m = hubView(hub, "malachite", "/h/alpha/");
  assert.equal(m.destination("other.jl"), undefined);
  assert.equal(m.destination("src/one.jl"), "/h/alpha/julix/?open=src%2Fone.jl");
});

test("the hub's address is the start of any path a shared hub serves", () => {
  assert.equal(sharedHubBase("/h/a1/"), "/h/a1/");
  assert.equal(sharedHubBase("/h/a1/malachite/notes"), "/h/a1/");
  for (const other of ["/", "blank", "/h/", "/h/a1", "/home/me/h/a1/", "//elsewhere.example/h/a1/"])
    assert.equal(sharedHubBase(other), undefined, other);
});
