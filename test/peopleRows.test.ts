// The people in a hub as rows of the People menu and as discs in Files (paperboat-ui#669): one wording for every app,
// on the desktop and on a shared hub's page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { filePeople, peopleRows, type PersonAt } from "../src/people/peopleRows.ts";
import { hubView } from "../src/workspace/hubView.ts";

const LOST = new Date(2026, 11, 24, 14, 5).getTime();
const PEOPLE: PersonAt[] = [
  { actor: "grace-1", name: "Grace", color: 2, state: "here", path: "a.md" },
  { actor: "grace-1", name: "Grace", color: 2, state: "away", path: "Lab notes.md" },
  { actor: "grace-1", name: "Grace", color: 2, state: "here", path: "a.md" },
  { actor: "grace-2", name: "Grace", color: 5, state: "lost", path: "a.md", since: LOST },
  { actor: "kai", name: "Kai", color: 3, state: "lost" },
  { name: "Grace", color: 1, state: "here" },
  { name: "Grace", color: 1, state: "away", path: null },
];

test("a row says where somebody is, and since when they are gone", () => {
  const rows = peopleRows(PEOPLE);
  assert.deepEqual(
    rows.map((r) => r.place),
    [
      "a.md",
      "Lab notes.md",
      "a.md",
      "Disconnected since 14:05 · a.md",
      "Disconnected · In the hub",
      "In the hub",
      "In the hub",
    ],
  );
  assert.equal(rows[3].disc.label, "Grace · Disconnected since 14:05 · a.md");
  assert.deepEqual(
    rows.map((r) => r.path ?? undefined),
    ["a.md", "Lab notes.md", "a.md", "a.md", undefined, undefined, undefined],
  );
});

test("namesakes are two people; without an id the name says who it is", () => {
  const ids = peopleRows(PEOPLE).map((r) => r.personId);
  assert.deepEqual([ids[0], ids[1], ids[2], ids[3]], ["grace-1", "grace-1", "grace-1", "grace-2"]);
  assert.equal(ids[5], ids[6]);
  assert.equal(new Set(ids).size, 4);
});

test("each window has a row of its own, which stays the same one as its person goes away", () => {
  const keys = peopleRows(PEOPLE).map((r) => r.key);
  assert.equal(new Set(keys).size, keys.length);
  const later = PEOPLE.map((p) => ({ ...p, state: "lost" as const, since: LOST }));
  assert.deepEqual(
    peopleRows(later).map((r) => r.key),
    keys,
  );
});

test("Files has who holds each file", () => {
  const files = filePeople(PEOPLE);
  assert.deepEqual(Object.keys(files), ["a.md", "Lab notes.md"]);
  assert.deepEqual(
    files["a.md"].map((d) => [d.id, d.state]),
    [
      ["grace-1", "here"],
      ["grace-1", "here"],
      ["grace-2", "lost"],
    ],
  );
  assert.equal(files.toString, undefined, "a file may have any name");
});

test("a shared hub's page says since when too, from what the hub answers", () => {
  const view = hubView(
    {
      id: "alpha",
      name: "Furuta Lab",
      apps: [],
      scripts: [],
      people: [{ actor: "kai", name: "Kai", color: 3, state: "lost", document: "src/one.jl", since: LOST }],
    },
    "julix",
    "/h/alpha/",
  );
  assert.equal(view.entries[0].place, "Disconnected since 14:05 · src/one.jl");
  assert.equal(view.files["src/one.jl"][0].label, "Kai · Disconnected since 14:05 · src/one.jl");
  assert.equal(view.visible[0].id, "kai");
});
