// A hub on a server, without a browser: what its People and Invitations say (peopleModel.ts), what `hubPeople` asks of
// the hub, and its pill and place in a Hubs window (hubModel.ts). hubPeopleBrowser.test.ts drives the windows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { describeHubButton, hubGroups, hubStatus, hubWhere, type Hub } from "../src/hub/hubModel.ts";
import { hubPeople, HubRefusal } from "../src/hub/hubPeople.ts";
import {
  type HubInvitation,
  type HubPeopleData,
  type HubPerson,
  invitationLine,
  isHost,
  listedInvitations,
  newPeople,
  peopleCount,
  placeOf,
  untilOptions,
  untilText,
} from "../src/hub/peopleModel.ts";

const person = (id: string, name: string, more: Partial<HubPerson> = {}): HubPerson => ({
  id,
  name,
  color: 2,
  role: "guest",
  may: "edit",
  here: [],
  ...more,
});
const invitation = (id: string, more: Partial<HubInvitation> = {}): HubInvitation => ({
  id,
  link: `https://furuta-lab.example.ts.net/join#ABCD-EFGH-JKM${id}`,
  many: false,
  may: "edit",
  until: "2027-01-01T12:00:00",
  used: 0,
  looked: false,
  ...more,
});
const NOW = new Date("2026-12-25T12:00:00");

test("where somebody is: their apps, the hub, or when they were last here", () => {
  const at = (...apps: string[]) =>
    placeOf(person("a", "Ada", { here: apps.map((app) => ({ app, file: null })) }), NOW);
  assert.equal(at("malachite"), "in Malachite");
  assert.equal(at("paperboat"), "in the hub");
  assert.equal(at("paperboat", "julix", "julix"), "in Julix");
  assert.equal(at("julix", "malachite", "simplicial"), "in Julix, Malachite and Simplicial");
  assert.equal(placeOf(person("a", "Ada"), NOW), "not here");
  assert.equal(placeOf(person("a", "Ada", { seen: "2026-12-25T09:14:00" }), NOW), "last here 09:14");
  assert.equal(placeOf(person("a", "Ada", { seen: "2026-12-23T09:14:00" }), NOW), "last here 23 Dec");
});

test("an invitation says until when, what it lets somebody do and how many joined", () => {
  assert.equal(untilText("2026-12-25T23:00:00", NOW), "until today");
  assert.equal(untilText("2026-12-26T12:00:00", NOW), "until tomorrow");
  assert.equal(untilText(null, NOW), "until you take it back");
  assert.equal(invitationLine(invitation("1"), NOW), "until 1 January · may edit");
  assert.equal(
    invitationLine(invitation("1", { many: true, may: "run", used: 2 }), NOW),
    "until 1 January · may edit and run code · 2 joined",
  );
  assert.deepEqual(
    untilOptions(NOW).map((o) => [o.value, o.label]),
    [
      [1, "Tomorrow"],
      [7, "1 January, in 7 days"],
      [30, "24 January, in 30 days"],
    ],
  );
});

test("what is listed, who is new, and who may change anything", () => {
  const data: HubPeopleData = {
    me: "mika",
    people: [person("mika", "Mika", { role: "host" }), person("ada", "Ada"), person("host", "", { role: "host" })],
    invitations: [
      invitation("1", { used: 1 }),
      invitation("2", { many: true, used: 3 }),
      invitation("3"),
      invitation("4"),
    ],
  };
  // not one for one person that was used, nor one its window still holds
  assert.deepEqual(
    listedInvitations(data, new Set(["4"])).map((i) => i.id),
    ["2", "3"],
  );
  // never the viewer, nor anybody without a name
  assert.deepEqual(
    newPeople(new Set(), data).map((p) => p.name),
    ["Ada"],
  );
  assert.deepEqual(newPeople(new Set(["ada"]), data), []);
  assert.equal(isHost(data), true);
  assert.equal(isHost({ ...data, me: "ada" }), false);
  assert.deepEqual([peopleCount(1), peopleCount(3)], ["1 person", "3 people"]);
});

/** A fetch that keeps what it was asked and answers in turn. */
function answers(...list: [number, unknown?][]) {
  const asked: [string, string, RequestInit["headers"], unknown, boolean | undefined][] = [];
  const fetcher = (async (url: string | URL | Request, init: RequestInit = {}) => {
    asked.push([init.method!, String(url), init.headers, init.body, init.keepalive]);
    const [status, data] = list.shift() ?? [200, {}];
    return new Response(status === 204 ? null : JSON.stringify(data ?? {}), { status });
  }) as typeof fetch;
  return { asked, fetcher };
}

test("hubPeople asks the contract's requests under the hub's auth/, a change as JSON also without a body", async () => {
  const json = { "content-type": "application/json" };
  const { asked, fetcher } = answers(
    [200, { me: "host", people: [{ id: "host", role: "host" }] }],
    [200, invitation("1")],
    [200, invitation("1")],
    [204],
    [200, person("a b", "Ada")],
    [204],
    [204],
  );
  const hub = hubPeople("/h/abc", fetcher);
  // the host before anybody used a host link: an id and a role are all there is
  assert.deepEqual(await hub.list(), {
    me: "host",
    people: [{ id: "host", role: "host", name: "", color: 1, may: "run", here: [{ app: "paperboat", file: null }] }],
    invitations: [],
  });
  await hub.invite({ many: false, may: "edit", days: null });
  await hub.change("1", { days: 30 });
  await hub.takeBack("1");
  await hub.setMay("a b", "run");
  await hub.remove("a b");
  await hub.leave();
  assert.deepEqual(asked, [
    ["GET", "/h/abc/auth/people", undefined, undefined, false],
    ["POST", "/h/abc/auth/invitations", json, '{"many":false,"may":"edit","days":null}', false],
    ["PATCH", "/h/abc/auth/invitations/1", json, '{"days":30}', false],
    ["DELETE", "/h/abc/auth/invitations/1", json, undefined, true],
    ["PATCH", "/h/abc/auth/people/a%20b", json, '{"may":"run"}', false],
    ["DELETE", "/h/abc/auth/people/a%20b", json, undefined, true],
    ["POST", "/h/abc/auth/leave", json, undefined, false],
  ]);
  // "../" from a page of the hub, and the Launcher's whole address
  const other = answers([204], [204]);
  await hubPeople("../", other.fetcher).leave();
  await hubPeople("https://furuta-lab.example.ts.net/h/abc/", other.fetcher).leave();
  assert.deepEqual(
    other.asked.map((a) => a[1]),
    ["../auth/leave", "https://furuta-lab.example.ts.net/h/abc/auth/leave"],
  );
});

test("a refusal says why in words; taken out says who did it; what is gone already is no failure", async () => {
  const refused = (status: number, data?: unknown) =>
    hubPeople("/h/abc/", answers([status, data]).fetcher)
      .invite({ many: false, may: "edit", days: 7 })
      .then(
        () => assert.fail("refused"),
        (e: HubRefusal) => [e.message, e.status, e.gone?.by],
      );
  assert.deepEqual(await refused(401, { gone: { by: "Mika" } }), ["Mika has taken you out of this hub.", 401, "Mika"]);
  assert.deepEqual(await refused(403), ["Only the host can do that.", 403, undefined]);
  assert.deepEqual(await refused(409, { state: "full" }), ["This hub is full.", 409, undefined]);
  assert.deepEqual(await refused(409, { error: "full" }), [
    "This hub has 100 open invitations. Take one back first.",
    409,
    undefined,
  ]);
  assert.deepEqual(await refused(500), ["The hub refused this (500).", 500, undefined]);
  assert.deepEqual(await refused(500, { error: "unwritten" }), [
    "The hub couldn't save the change, so nothing changed.",
    500,
    undefined,
  ]);
  const away = hubPeople("/h/abc/", (async () => {
    throw new TypeError("no network");
  }) as unknown as typeof fetch);
  await assert.rejects(away.list(), { message: "Can't reach the hub." });
  // a page that isn't the hub's answer (a proxy's) is no list of people
  await assert.rejects(hubPeople("/h/abc/", answers([200, {}]).fetcher).list(), HubRefusal);
  await hubPeople("/h/abc/", answers([404]).fetcher).takeBack("1");
  assert.equal(await hubPeople("/h/abc/", answers([404]).fetcher).remove("p"), undefined);
  // somebody who came with a link for several people that still lets people in: the hub says which
  const link = invitation("1");
  assert.deepEqual(await hubPeople("/h/abc/", answers([200, { invitation: link }]).fetcher).remove("p"), link);
  assert.equal(await hubPeople("/h/abc/", answers([204]).fetcher).remove("p"), undefined);
  await assert.rejects(hubPeople("/h/abc/", answers([404]).fetcher).setMay("p", "run"));
});

test("a hub on a server: its pill says server, its connection only when it is off, and its own group in Hubs", () => {
  const hub: Hub = {
    id: "f",
    name: "Furuta Lab",
    place: "server",
    path: "~/Hubs/Furuta Lab",
    address: "furuta-lab.example.ts.net",
  };
  assert.deepEqual(describeHubButton(hub), {
    connected: true,
    kind: "server",
    name: "Furuta Lab",
    placeLabel: "server",
    address: "furuta-lab.example.ts.net",
    status: "available",
    missing: false,
    title: "Furuta Lab · server (furuta-lab.example.ts.net)",
  });
  const off = { ...hub, remoteStatus: "unavailable" as const };
  assert.equal(describeHubButton(off).title, "Furuta Lab · server · unavailable (furuta-lab.example.ts.net)");
  assert.deepEqual(hubStatus(off), { text: "unavailable", bad: true });
  assert.equal(hubStatus(hub), null);
  assert.equal(hubWhere(hub), "Server · furuta-lab.example.ts.net");
  assert.deepEqual(
    hubGroups([hub, { place: "google-drive" as const }, { place: "local" as const }]).map((g) => [
      g.label,
      g.hubs.length,
    ]),
    [
      ["This computer", 2],
      ["Server", 1],
    ],
  );
  assert.deepEqual(
    hubGroups([{ place: "remote" as const }]).map((g) => g.label),
    ["Remote hubs"],
  );
});
