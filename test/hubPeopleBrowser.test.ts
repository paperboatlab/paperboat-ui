// People and Invitation of a hub on a server in a browser, against hubStandIn.ts: what the host does with them, what a
// guest sees, and which invitations stay when their window closes. KIT_SHOTS=<folder> keeps pictures, light and dark.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { HubPerson } from "../src/hub/peopleModel.ts";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";
import { HUB, type StandIn, standIn } from "./hubStandIn.ts";

let page: Chromium;
let hub: StandIn;
const options = { skip: NO_CHROMIUM, timeout: 90_000 };
const NAMED = "furuta-lab.example.ts.net";

before(
  async () => {
    if (NO_CHROMIUM) return;
    hub = await standIn();
    page = await openChromium("people", {
      width: 1000,
      height: 720,
      args: [`--host-resolver-rules=MAP ${NAMED} 127.0.0.1`],
    });
    await page.send("Page.enable");
    await page.send("Browser.grantPermissions", {
      origin: hub.url,
      permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
    });
    await page.bundle("test/hubPeople.page.tsx");
    hub.serve = page.dir;
  },
  { timeout: 60_000 },
);
after(async () => {
  await page?.close();
  await hub?.close();
});

const person = (id: string, name: string, more: Partial<HubPerson> = {}): HubPerson => ({
  id,
  name,
  color: 2,
  role: "guest",
  may: "edit",
  here: [],
  ...more,
});
const MIKA = person("mika", "Mika", { color: 1, role: "host", may: "run", here: [{ app: "paperboat", file: null }] });

beforeEach(() => {
  if (NO_CHROMIUM) return;
  hub.links.clear();
  hub.asked.length = 0;
  Object.assign(hub.people, {
    me: "mika",
    people: [{ ...MIKA }],
    invitations: [],
    gone: undefined,
    unwritten: undefined,
  });
});

/** The page afresh, once it has read the people. */
async function open(query = "", at = hub.url) {
  await page.navigate("about:blank");
  await page.navigate(`${at}/h/${HUB}/${query}`);
  assert.ok(await page.until(`!!document.querySelector(".pb-people-row, .pb-people-gone")`), "the people came");
}

const button = (name: string, within = "document") =>
  `[...${within}.querySelectorAll('button, [role="menuitem"], [role="menuitemradio"]')].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()).startsWith(${JSON.stringify(name)}))`;
const DIALOG = `document.querySelector(".pb-invite-dialog")`;
/** A click where the pointer reaches it, as a person's. */
const press = async (name: string, within?: string) => {
  assert.ok(await page.until(`!!(${button(name, within)})`), `a key ${name}`);
  const [x, y] = await page.middle(button(name, within));
  await page.click(x, y);
};
const waitFor = async (expression: string, what: string) => assert.ok(await page.until(expression, 100, 100), what);
const rows = (list: string) =>
  page.ev<string[]>(
    `[...document.querySelectorAll('[aria-label="${list}"] > li .pb-people-name')].map((e) => [...e.children].map((c) => c.textContent).join(" | "))`,
  );
const changes = () =>
  hub.asked.filter((a) => a.method !== "GET" && a.path.startsWith(`/h/${HUB}/auth/`)).map((a) => [a.method, a.body]);
const link = () => hub.people.invitations[0]!.link;
/** Opens the Invitation and waits until its link stands there. */
async function invite() {
  await press("Invite…");
  await waitFor(`!!document.querySelector(".pb-invite-link code")?.textContent`, "the link came");
}
const closed = () => waitFor(`!${DIALOG}`, "the window closed");
/** What a browser does with the link: looks at it, or joins. */
const visit = (path: "/join/look" | "/join", more: object = {}) =>
  fetch(`${hub.url}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: link().split("#")[1], ...more }),
  });

/** Pictures of the page as it is, light and dark. */
async function shot(name: string) {
  for (const theme of ["light", "dark"]) {
    await page.ev(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}`);
    await page.settle();
    page.save("KIT_SHOTS", `${name}-${theme}`, await page.shot());
  }
  await page.ev(`document.documentElement.dataset.theme = "light"`);
}

test(
  "an invitation is valid as soon as its window is open, and goes with it unless it was copied, read or used",
  options,
  async () => {
    await open();
    assert.deepEqual(await rows("People"), ["Mika you | in the hub"]);
    await invite();
    assert.deepEqual(changes(), [["POST", { many: false, may: "edit", days: 7 }]]);
    assert.equal(hub.people.invitations.length, 1);
    assert.equal(await page.ev(`document.querySelector(".pb-invite-link code").textContent`), link());
    assert.ok(await page.ev(`document.querySelector(".pb-invite-qr path").getAttribute("d").length > 500`));
    assert.equal(await page.ev(`document.activeElement.textContent`), "One person", "the keyboard starts in the form");
    // behind its window it isn't listed yet
    assert.equal(await page.ev(`!!document.querySelector('[aria-label="Invitations"]')`), false);
    await shot("invitation");

    await press("Several people", DIALOG);
    await press("Edit and run code", DIALOG);
    await press("Until", DIALOG);
    await press("Tomorrow");
    await waitFor(`${DIALOG}.textContent.includes("Tomorrow")`, "until tomorrow");
    // the window says what was pressed before the hub has it
    for (let i = 0; i < 50 && changes().length < 4; i++) await sleep(100);
    assert.deepEqual(changes().slice(1), [
      ["PATCH", { many: true }],
      ["PATCH", { may: "run" }],
      ["PATCH", { days: 1 }],
    ]);

    // Esc, with nothing done: taken back
    await page.key("Escape");
    await closed();
    await waitFor(`!document.querySelector('[aria-label="Invitations"]')`, "nothing listed");
    for (let i = 0; i < 50 && hub.people.invitations.length; i++) await sleep(100);
    assert.deepEqual(hub.people.invitations, []);
    assert.deepEqual(changes().at(-1), ["DELETE", undefined]);
  },
);

test("a copied link stays, is listed, and can be copied again and taken back", options, async () => {
  await open();
  await invite();
  await press("Copy link", DIALOG);
  await waitFor(`!!(${button("Copied", DIALOG)})`, "Copied");
  assert.equal(await page.ev("navigator.clipboard.readText()"), link());
  await press("Done", DIALOG);
  await closed();
  await waitFor(`!!document.querySelector('[aria-label="Invitations"] li')`, "listed");
  assert.match((await rows("Invitations"))[0]!, /^One person \| until \d+ \w+ · may edit$/);
  await shot("people-host-invitation");

  await page.ev("navigator.clipboard.writeText('')");
  const list = `document.querySelector('[aria-label="Invitations"]')`;
  await press("Copy link", list);
  await waitFor(`!!(${button("Copied", list)})`, "Copied");
  assert.equal(await page.ev("navigator.clipboard.readText()"), link());
  await press("Take back", list);
  await waitFor(`!${list}`, "gone from the list");
  assert.deepEqual(hub.people.invitations, []);
});

test("a link somebody else opened stays when its window closes (its QR code was read)", options, async () => {
  await open();
  await invite();
  assert.equal((await visit("/join/look")).status, 200);
  await press("Done", DIALOG);
  await closed();
  await waitFor(`!!document.querySelector('[aria-label="Invitations"] li')`, "listed");
  assert.equal(hub.people.invitations.length, 1);
  assert.deepEqual(
    changes().filter(([method]) => method === "DELETE"),
    [],
  );
});

test(
  "somebody joins: said once, listed, and the one-person link is used up; the host changes what they may do and takes them out",
  options,
  async () => {
    await open();
    await invite();
    assert.equal((await visit("/join", { name: "Ada" })).status, 200);
    await waitFor(`${DIALOG}.textContent.includes("Ada has joined with it.")`, "the window says who");
    await waitFor(
      `[...document.querySelectorAll(".toast")].some((t) => t.textContent.includes("Ada has joined"))`,
      "the toast",
    );
    assert.equal(await page.ev(`${button("Copy link", DIALOG)}.disabled`), true);
    await shot("invitation-used");
    await press("Done", DIALOG);
    await closed();
    await waitFor(`document.querySelectorAll('[aria-label="People"] > li').length === 2`, "two people");
    assert.deepEqual(await rows("People"), ["Mika you | in the hub", "Ada | in Malachite"]);
    assert.equal(await page.ev(`!!document.querySelector('[aria-label="Invitations"]')`), false, "used: not listed");
    assert.deepEqual(
      changes().filter(([method]) => method === "DELETE"),
      [],
    );
    assert.equal(
      await page.ev(
        `[...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith("People")).textContent`,
      ),
      "People2",
    );
    await shot("people-host");

    await press("Ada may");
    await press("Edit and run code");
    await waitFor(`${button("Ada may")}.textContent.includes("Edit and run code")`, "may run");
    assert.deepEqual(changes().at(-1), ["PATCH", { may: "run" }]);

    // a change the hub can't write is said, and the row keeps what the hub holds
    hub.people.unwritten = true;
    await press("Ada may");
    await press("Edit");
    await waitFor(
      `[...document.querySelectorAll(".toast")].some((t) => t.textContent.includes("Couldn't change what Ada may do") && t.textContent.includes("The hub couldn't save the change, so nothing changed."))`,
      "said",
    );
    assert.match(await page.ev(`${button("Ada may")}.textContent`), /Edit and run code/);
    hub.people.unwritten = false;
    await press("Dismiss", `[...document.querySelectorAll(".toast")].find((t) => t.textContent.includes("Couldn't"))`);
    await waitFor(
      `![...document.querySelectorAll(".toast")].some((t) => t.textContent.includes("Couldn't"))`,
      "closed",
    );

    await press("Ada: more");
    await press("Remove…");
    await waitFor(`!!document.querySelector('[role="dialog"][aria-label="Remove Ada"]')`, "asked once");
    assert.equal(
      await page.ev(`document.querySelector('[role="dialog"][aria-label="Remove Ada"] p').textContent`),
      "Ada leaves Furuta Lab at once and needs a new invitation to come back. What Ada wrote stays.",
    );
    assert.equal(await page.ev("document.activeElement.textContent.startsWith('Cancel')"), true);
    await shot("remove");
    await press("Remove", `document.querySelector('[role="dialog"][aria-label="Remove Ada"]')`);
    await waitFor(`document.querySelectorAll('[aria-label="People"] > li').length === 1`, "gone");
    assert.deepEqual(changes().at(-1), ["DELETE", undefined]);
    assert.equal(hub.people.people.length, 1);
  },
);

test("taking out somebody who came with a link for several says the link still lets people in", options, async () => {
  await open();
  await invite();
  await press("Several people", DIALOG);
  for (let i = 0; i < 50 && !hub.people.invitations[0]!.many; i++) await sleep(100);
  await press("Copy link", DIALOG);
  assert.equal((await visit("/join", { name: "Ada" })).status, 200);
  await press("Done", DIALOG);
  await closed();
  await waitFor(`document.querySelectorAll('[aria-label="People"] > li').length === 2`, "two people");
  await press("Ada: more");
  await press("Remove…");
  await waitFor(`!!document.querySelector('[role="dialog"][aria-label="Remove Ada"]')`, "asked");
  assert.equal(
    await page.ev(`document.querySelector('[role="dialog"][aria-label="Remove Ada"] p').textContent`),
    "Ada leaves Furuta Lab at once. The link Ada came with is for several people and lets Ada back in until you take it back. What Ada wrote stays.",
  );
  await shot("remove-link-open");
  await press("Remove", `document.querySelector('[role="dialog"][aria-label="Remove Ada"]')`);
  const banner = `document.querySelector(".pb-banner")`;
  await waitFor(`!!${banner}`, "said");
  assert.equal(
    await page.ev(`${banner}.querySelector("p").textContent`),
    "The link Ada came with still lets people in.",
  );
  await shot("removed-link-open");
  await press("Take it back", banner);
  await waitFor(`!${banner} && !document.querySelector('[aria-label="Invitations"]')`, "taken back");
  assert.equal(hub.people.invitations.length, 0);
});

test("a link for one person that was used shows as used, with the name of who came with it", options, async () => {
  await open();
  await invite();
  // somebody else turns up first, by another way: not with this link
  hub.people.people.push(person("jonas", "Jonas", { color: 3 }));
  await waitFor(`document.querySelectorAll('[aria-label="People"] > li').length === 2`, "Jonas is there");
  assert.equal((await visit("/join", { name: "Ada" })).status, 200);
  await waitFor(`${DIALOG}.textContent.includes("has joined with it.")`, "used");
  assert.ok(await page.ev(`${DIALOG}.textContent.includes("Ada has joined with it.")`), "the name of who came with it");
  // the link is dead: nothing of it is offered, and nothing of it can be changed
  assert.equal(await page.ev(`${button("Copy link", DIALOG)}.disabled`), true);
  assert.equal(await page.ev(`!!${DIALOG}.querySelector(".pb-invite-qr")`), false);
  const controls = `[...${DIALOG}.querySelectorAll('[role="radio"], [aria-label^="Until"]')]`;
  assert.deepEqual(await page.ev(`${controls}.map((e) => e.disabled)`), [true, true, true, true, true]);
  await press("Done", DIALOG);
  await closed();
  await sleep(500);
  assert.deepEqual(
    changes().filter(([method]) => method === "DELETE"),
    [],
  );
});

const chosen = () =>
  page.ev<string[]>(`[...${DIALOG}.querySelectorAll('[role="radio"][aria-checked="true"]')].map((e) => e.textContent)`);

test(
  "changes are sent one after the other, and after each answer the window shows what the hub holds",
  options,
  async () => {
    await open();
    await invite();
    // the first change waits for the test, then fails
    await page.ev(`(() => {
    const real = window.fetch;
    window.patches = 0;
    window.fetch = async (url, init) => {
      if (init?.method !== "PATCH" || ++window.patches > 1) return real(url, init);
      await new Promise((go) => (window.answer = go));
      return new Response('{"error":"unwritten"}', { status: 500 });
    };
  })()`);
    await press("Several people", DIALOG);
    await press("Edit and run code", DIALOG);
    await sleep(300);
    assert.equal(await page.ev("window.patches"), 1, "the second waits for the first's answer");
    assert.deepEqual(await chosen(), ["Several people", "Edit and run code"], "both as pressed meanwhile");
    await page.ev("window.answer()");
    for (let i = 0; i < 60 && hub.people.invitations[0]!.may !== "run"; i++) await sleep(100);
    await sleep(500);
    assert.deepEqual([hub.people.invitations[0]!.many, hub.people.invitations[0]!.may], [false, "run"]);
    assert.deepEqual(await chosen(), ["One person", "Edit and run code"]);
  },
);

test("a narrow window wraps the lines of People and cuts none", options, async () => {
  const long = "Jonas Alexander Lindqvist-Berg";
  const here = [
    { app: "malachite", file: null },
    { app: "julix", file: null },
  ];
  hub.people.people.push(person("jonas", long, { color: 3, may: "run", here }));
  hub.people.invitations.push({
    id: "class",
    link: `https://${NAMED}/join#ABCD-EFGH-JKMN`,
    many: true,
    may: "run",
    until: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    used: 2,
    looked: true,
  });
  await page.resize(400, 760);
  try {
    await open("?browser");
    await page.settle();
    const cut = await page.ev<string[]>(
      `[...document.querySelectorAll(".pb-people-name > *")].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)`,
    );
    assert.deepEqual(cut, []);
    const outside = await page.ev<number>(
      `[...document.querySelectorAll(".pb-people-row")].filter((row) => [...row.querySelectorAll("button")].some((b) => b.getBoundingClientRect().right > row.getBoundingClientRect().right)).length`,
    );
    assert.equal(outside, 0, "every key inside its row");
    await shot("narrow");
  } finally {
    await page.resize(1000, 720);
  }
});

test("a guest sees who is there and nothing to change", options, async () => {
  Object.assign(hub.people, {
    me: "ada",
    people: [
      { ...MIKA, here: [{ app: "malachite", file: "notes/pump.md" }] },
      person("ada", "Ada", {
        here: [
          { app: "julix", file: null },
          { app: "malachite", file: null },
        ],
      }),
      person("jonas", "Jonas", { color: 3, may: "run", seen: new Date().toISOString() }),
    ],
  });
  await open();
  const people = await rows("People");
  assert.deepEqual(people.slice(0, 2), ["Mika | in Malachite", "Ada you | in Julix and Malachite"]);
  assert.match(people[2]!, /^Jonas \| last here \d/);
  assert.equal(
    await page.ev(
      `[...document.querySelectorAll('[aria-label="People"] .pb-people-may')].map((e) => e.textContent).join()`,
    ),
    "Host,Edit,Edit and run code",
  );
  assert.equal(await page.ev(`!!(${button("Invite…")})`), false);
  assert.equal(await page.ev(`document.querySelectorAll('[aria-label="People"] button').length`), 0);
  assert.equal(await page.ev(`!!document.querySelector('[aria-label="Invitations"]')`), false);
  await shot("people-guest");

  // the hub's own window in a browser, People first; its pill says the name only
  await open("?browser");
  assert.equal(await page.ev(`document.querySelector('[role="tab"][aria-selected="true"]').textContent`), "People3");
  assert.equal(await page.ev(`document.querySelector(".pb-hub-pill").textContent`), "Furuta Lab");
  await shot("browser-guest");

  // taken out: what to do, and nothing more asked
  hub.people.gone = { by: "Mika" };
  await waitFor(`!!document.querySelector(".pb-people-gone")`, "told");
  assert.equal(
    await page.ev(`document.querySelector(".pb-people-gone").textContent`),
    "Mika has taken you out of this hub.To come back, ask for a new invitation.",
  );
  await shot("gone");
  const asked = hub.asked.length;
  await sleep(4000);
  assert.equal(hub.asked.length, asked);
});

test("the host's window in a browser, and the pill in the Launcher", options, async () => {
  hub.people.people.push(person("ada", "Ada", { here: [{ app: "malachite", file: null }] }));
  await open();
  assert.equal(await page.ev(`document.querySelector(".pb-hub-pill").textContent`), "Furuta Lab·server");
  await open("?browser");
  assert.ok(await page.ev(`!!(${button("Invite…")}) && !!(${button("Ada: more")})`));
  await shot("browser-host");
  // the Overview is still there
  await press("Overview");
  await waitFor(`!!document.querySelector(".hub-stats")`, "the counts");
});

test("over plain http there is no navigator.clipboard, and Copy link still copies", options, async () => {
  await open("", `http://${NAMED}:${hub.port}`);
  assert.equal(await page.ev("navigator.clipboard === undefined"), true);
  await invite();
  await press("Copy link", DIALOG);
  await waitFor(`!!(${button("Copied", DIALOG)})`, "Copied");
  // pasted where a person would
  await page.ev(
    `(() => { const t = document.createElement("input"); t.id = "paste"; ${DIALOG}.append(t); t.focus(); })()`,
  );
  await page.ev(`document.execCommand("paste")`);
  await press("Done", DIALOG);
  await closed();
  await waitFor(`!!document.querySelector('[aria-label="Invitations"] li')`, "kept");
});
