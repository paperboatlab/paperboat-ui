// The page a link opens (@paperboatlab/ui/join-server) in a browser, against hubStandIn.ts over https: each thing it
// says, the code gone from the address bar and kept for a reload, names written as text, the keyboard alone, a phone,
// dark, and no request past its own host or past its policy. KIT_SHOTS=<folder> keeps a picture of each state, light
// and dark.
import assert from "node:assert/strict";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";
import { HUB, type Link, type StandIn, standIn, TICKET } from "./hubStandIn.ts";

const CODE = "ABCD-EFGH-JKMN";
let page: Chromium;
let hub: StandIn;
/** The same over plain http, which the app takes on the computer's own network only. */
let plain: StandIn;

before(
  async () => {
    if (NO_CHROMIUM) return;
    hub = await standIn({ secure: true });
    plain = await standIn();
    page = await openChromium("join", {
      width: 900,
      height: 700,
      args: [
        "--host-resolver-rules=MAP furuta-lab.example.ts.net 127.0.0.1, MAP furuta-lab.local 127.0.0.1",
        "--ignore-certificate-errors",
      ],
    });
    await page.send("Page.enable");
    // before the page's own script, so a refusal of the policy is seen
    await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `addEventListener("securitypolicyviolation", (e) => sessionStorage.setItem("csp", (sessionStorage.getItem("csp") || "") + e.violatedDirective + " " + e.blockedURI + "; "))`,
    });
  },
  { timeout: 30_000 },
);
after(async () => {
  await page?.close();
  await hub?.close();
  await plain?.close();
});

const visible = (id: string) =>
  `(() => { const e = document.getElementById(${JSON.stringify(id)}); return !!e && e.getClientRects().length > 0 })()`;
const text = (id: string) => page.ev<string>(`document.getElementById(${JSON.stringify(id)}).textContent`);
const focused = () => page.ev<string>("document.activeElement.id || document.activeElement.tagName");
const look = () => hub.asked.filter((a) => a.path === "/join/look").length;
/** Waits until the page is at `path`. */
const arrived = (path: string) => page.until(`location.pathname === ${JSON.stringify(path)}`, 80);

/** Opens a link on a page loaded afresh, and waits for what it says. */
async function open(code: string, link: Link | undefined, ready = "said", host = hub.url) {
  hub.links.clear();
  if (link) hub.links.set(CODE, link);
  await page.send("Network.clearBrowserCookies");
  await page.navigate("about:blank");
  await page.navigate(`${host}/join#${code}`);
  assert.ok(await page.until(visible(ready)), `#${ready} came`);
}
const says = async () => [
  await page.ev<string>(`document.getElementById("hub").hidden ? "" : document.getElementById("hub").textContent`),
  await text("says"),
  await text("next"),
];
const type = async (words: string) => {
  for (const c of words) await page.key(c);
};
/** A picture of what is shown, light and dark, into KIT_SHOTS. */
async function shot(name: string) {
  for (const scheme of ["light", "dark"]) {
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
    await page.settle();
    page.save("KIT_SHOTS", `join-${name}-${scheme}`, await page.shot());
  }
  await page.send("Emulation.setEmulatedMedia", { features: [] });
}

test("a guest's link: who invites, a name and Join, by the keyboard alone; the code leaves the address", {
  skip: NO_CHROMIUM,
}, async () => {
  // small letters and no hyphens are read too
  await open("abcdefghjkmn", { for: "guest" }, "open");
  assert.equal(await text("hub"), "Furuta Lab");
  assert.equal(await page.ev("document.title"), "Furuta Lab — Paperboat");
  assert.equal(await text("by"), "Mika invites you");
  assert.equal(await text("disc"), "M");
  assert.deepEqual(hub.asked.at(-1)?.body, { code: CODE });
  assert.equal(await page.ev("location.hash"), "");
  assert.equal(await page.ev("location.href.includes('ABCD')"), false);
  assert.equal(await page.ev("history.state.code"), CODE);
  assert.equal(await focused(), "name");
  assert.equal(await page.ev(`document.getElementById("join").disabled`), true);
  await shot("guest");

  // a reload has no # any more and reads the code from the tab's history entry
  const before = look();
  await page.send("Page.reload");
  assert.ok(await page.until(`${visible("open")} && document.readyState === "complete"`));
  assert.equal(await text("by"), "Mika invites you");
  assert.equal(look(), before + 1);

  // Tab goes name, Join (once there is a name), Open in Paperboat
  await page.until(`document.activeElement.id === "name"`);
  await type("Ada");
  assert.equal(await page.ev(`document.getElementById("join").disabled`), false);
  await page.key("Tab");
  assert.equal(await focused(), "join");
  await page.key("Tab");
  assert.equal(await focused(), "app");
  // the app's link is made when the key is pressed: a ticket in it, never the code
  await page.ev(`HTMLAnchorElement.prototype.click = function () { (window.opened ||= []).push(this.href) }`);
  await page.key("Enter");
  assert.ok(await page.until("window.opened"));
  assert.deepEqual(await page.ev("window.opened"), [`paperboat://join/127.0.0.1:${hub.port}#${TICKET}`]);
  const asked = hub.asked.at(-1);
  assert.deepEqual([asked?.path, asked?.body], ["/join/ticket", { code: CODE, name: "Ada" }]);
  assert.equal(await page.ev(`document.getElementById("app").disabled`), false);
  await page.ev(`document.getElementById("name").focus()`);
  await page.key("Enter");
  assert.ok(await arrived(`/h/${HUB}/`), "in the hub");
  assert.deepEqual(hub.asked.filter((a) => a.path === "/join" && a.method === "POST").at(-1)?.body, {
    code: CODE,
    name: "Ada",
  });
  assert.equal(await page.ev("history.length > 0 && location.hash"), "");
});

test("in the hub already: the link takes you there, and isn't used", { skip: NO_CHROMIUM }, async () => {
  await open(CODE, { for: "guest" }, "open");
  await type("Ada");
  await page.key("Enter");
  assert.ok(await arrived(`/h/${HUB}/`));
  const joins = hub.asked.filter((a) => a.path === "/join" && a.method === "POST").length;
  // the cookie is kept: the same link again, though it is used now
  await page.navigate("about:blank");
  await page.navigate(`${hub.url}/join#${CODE}`);
  assert.ok(await arrived(`/h/${HUB}/`), "back in the hub");
  assert.equal(hub.asked.filter((a) => a.path === "/join" && a.method === "POST").length, joins);
});

test("the host's own link, and each way a link no longer works, with what to do next", {
  skip: NO_CHROMIUM,
}, async () => {
  await open(CODE, { for: "host" }, "open");
  assert.equal(await page.ev(visible("host")), true);
  assert.equal(await page.ev(visible("guest")), false);
  assert.equal(await text("host"), "You become the host of this hub.");
  await shot("host");

  await open(CODE, { for: "guest", used: true });
  assert.deepEqual(await says(), ["Furuta Lab", "This link has been used. It worked once.", "Ask Mika for a new one."]);
  await shot("used");

  await open(CODE, { for: "host", used: true });
  assert.deepEqual(await says(), [
    "Furuta Lab",
    "This link has been used. It worked once.",
    "For a new one, run paperboat share on the server.",
  ]);

  await open(CODE, undefined);
  assert.deepEqual(await says(), ["", "This link no longer works.", "Ask whoever sent it for a new one."]);
  await shot("off");

  // no link at all asks nothing
  const before = look();
  await page.navigate("about:blank");
  await page.navigate(`${hub.url}/join`);
  assert.ok(await page.until(visible("said")));
  assert.equal(await text("says"), "This link no longer works.");
  assert.equal(look(), before);
});

test("another link pasted into the same tab is looked at", { skip: NO_CHROMIUM }, async () => {
  await open(CODE, undefined);
  hub.links.set("2345-6789-ABCD", { for: "guest", hub: "Pendulum Notes" });
  await page.navigate(`${hub.url}/join#2345-6789-ABCD`); // the same document: only the # changes
  assert.ok(await page.until(visible("open")));
  assert.equal(await text("hub"), "Pendulum Notes");
  assert.equal(await page.ev("location.hash"), "");
});

test("joining that doesn't go through: a full hub, a name it won't have, a wait", { skip: NO_CHROMIUM }, async () => {
  const join = async (refuse: Link["refuse"]) => {
    await open(CODE, { for: "guest", refuse }, "open");
    await type("Ada");
    await page.key("Enter");
  };
  await join({ status: 409, body: { state: "full" } });
  assert.ok(await page.until(visible("said")));
  assert.deepEqual(await says(), [
    "Furuta Lab",
    "This hub is full.",
    "Ask Mika to make room, then open the link again.",
  ]);
  await shot("full");

  await join({ status: 400, body: { error: "name" } });
  assert.ok(await page.until(visible("why")));
  assert.equal(await text("why"), "That name can't be used. Try another.");
  assert.equal(await page.ev(`document.getElementById("name").getAttribute("aria-invalid")`), "true");
  assert.equal(await focused(), "name");
  assert.equal(await page.ev(`document.getElementById("join").disabled`), false);
  await shot("name");
  await page.key("x"); // typing takes the sentence back
  assert.equal(await page.ev(visible("why")), false);

  await join({ status: 429, body: {}, retryAfter: 30 });
  assert.ok(await page.until(visible("why")));
  assert.equal(await text("why"), "Too many tries. Wait a moment, then try again.");

  await join({ status: 500, body: {} });
  assert.ok(await page.until(visible("why")));
  assert.equal(await text("why"), "Couldn't join. Try again.");

  await join({ status: 500, body: { error: "unwritten" } });
  assert.ok(await page.until(visible("why")));
  assert.equal(await text("why"), "This hub can't keep your sign-in right now. Tell the person who shares it.");
  assert.equal(await page.ev(`document.getElementById("join").disabled`), false);
  await shot("unwritten");
});

test("after too many tries Join waits as long as the server says", { skip: NO_CHROMIUM }, async () => {
  await open(CODE, { for: "guest", refuse: { status: 429, body: {}, retryAfter: 2 } }, "open");
  const joins = () => hub.asked.filter((a) => a.path === "/join" && a.method === "POST").length;
  const off = () => page.ev<boolean>(`document.getElementById("join").disabled`);
  const before = joins();
  await type("Ada");
  await page.key("Enter");
  assert.ok(await page.until(visible("why")));
  assert.equal(joins(), before + 1);
  assert.equal(await off(), true);
  // neither typing nor Enter gets past it, and the reason stays
  await type("m");
  await page.key("Enter");
  await sleep(300);
  assert.equal(await off(), true);
  assert.equal(await page.ev(visible("why")), true);
  assert.equal(joins(), before + 1);
  assert.ok(await page.until(`!document.getElementById("join").disabled`, 60), "on again");
  await page.key("Enter");
  for (let i = 0; i < 40 && joins() === before + 1; i++) await sleep(50);
  assert.equal(joins(), before + 2);
});

test("a wait and a server that doesn't answer: Try again, after the time the server asks", {
  skip: NO_CHROMIUM,
}, async () => {
  await open(CODE, { for: "guest", refuseLook: { status: 429, body: {}, retryAfter: 1 } });
  assert.equal(await text("says"), "Too many tries. Wait a moment, then try again.");
  assert.equal(await page.ev(`document.getElementById("again").disabled`), true);
  assert.ok(await page.until(`!document.getElementById("again").disabled`, 40));
  hub.links.set(CODE, { for: "guest" });
  await page.ev(`document.getElementById("again").focus()`);
  await page.key("Enter");
  assert.ok(await page.until(visible("open")));

  await open(CODE, { for: "guest", refuseLook: { status: 500, body: {} } });
  assert.equal(await text("says"), "Can't reach the hub. Check your connection, then try again.");
  assert.equal(await page.ev(visible("again")), true);
  await shot("unreachable");
});

test("Open in Paperboat that gets no ticket says why, and opens nothing", { skip: NO_CHROMIUM }, async () => {
  const press = async (link: Link) => {
    await open(CODE, { for: "guest" }, "open");
    await page.ev(`HTMLAnchorElement.prototype.click = function () { (window.opened ||= []).push(this.href) }`);
    hub.links.set(CODE, link); // what has become of the link since it was looked at
    await page.ev(`document.getElementById("app").click()`);
  };
  for (const [status, sentence] of [
    [503, "This hub isn't reachable right now. Try again in a moment."],
    [429, "Too many tries. Wait a moment, then try again."],
    [404, "Couldn't open Paperboat. Try again."],
  ] as const) {
    await press({ for: "guest", refuseTicket: { status, body: {} } });
    assert.ok(await page.until(visible("why")));
    assert.equal(await text("why"), sentence);
    assert.equal(await page.ev("window.opened"), undefined);
  }
  await press({ for: "guest", used: true });
  assert.ok(await page.until(visible("said")));
  assert.deepEqual(await says(), ["Furuta Lab", "This link has been used. It worked once.", "Ask Mika for a new one."]);
  assert.equal(await page.ev("window.opened"), undefined);
});

test("a hub that can't be reached just now is said, on looking and on joining", { skip: NO_CHROMIUM }, async () => {
  const away = { status: 503, body: {}, retryAfter: 10 };
  await open(CODE, { for: "guest", refuseLook: away });
  assert.equal(await text("says"), "This hub isn't reachable right now. Try again in a moment.");
  assert.equal(await page.ev(`document.getElementById("again").disabled`), false);
  await shot("away");

  await open(CODE, { for: "guest", refuse: away }, "open");
  await type("Ada");
  await page.key("Enter");
  assert.ok(await page.until(visible("why")));
  assert.equal(await text("why"), "This hub isn't reachable right now. Try again in a moment.");
  assert.equal(await page.ev(`document.getElementById("join").disabled`), false);
});

test("what the server says is text, never markup", { skip: NO_CHROMIUM }, async () => {
  const name = `<img src=x onerror="window.ran=1">`;
  await open(CODE, { for: "guest", hub: name, by: `<b>Mika</b>` }, "open");
  assert.equal(await text("hub"), name);
  assert.equal(await text("by"), "<b>Mika</b> invites you");
  assert.equal(await page.ev(`document.querySelectorAll("main img, main b").length`), 0);
  assert.equal(await page.ev("window.ran"), undefined);
  // a long name wraps inside the card instead of widening it
  await open(CODE, { for: "guest", hub: "A".repeat(60) }, "open");
  assert.ok(await page.ev(`document.querySelector("main").getBoundingClientRect().width <= 340`));
});

test("nothing is asked of another host, and the policy refuses nothing of the page's own", {
  skip: NO_CHROMIUM,
}, async () => {
  await open(CODE, { for: "guest" }, "open");
  const fetched = await page.ev<string[]>(`performance.getEntriesByType("resource").map((e) => e.name)`);
  for (const url of fetched) assert.ok(url.startsWith(hub.url) || url.startsWith("data:"), url);
  assert.equal(await page.ev(`document.fonts.check('600 24px "Schibsted Grotesk"')`), true);
  assert.equal(await page.ev(`sessionStorage.getItem("csp")`), null);
  // the policy does refuse: a script of the page's own making
  await page.ev(`fetch("https://example.org/").catch(() => {})`);
  assert.ok(await page.until(`(sessionStorage.getItem("csp") || "").includes("connect-src")`), "the listener hears");
});

test("over plain http: Open in Paperboat on the computer's own network only, the line wherever others can read", {
  skip: NO_CHROMIUM,
}, async () => {
  plain.links.set(CODE, { for: "guest" });
  // the stand-in listens on 127.0.0.1; this gives it [::1] too
  const six = net.createServer((from) => from.pipe(net.connect(plain.port, "127.0.0.1")).pipe(from));
  await new Promise<void>((done) => six.listen(0, "::1", done));
  try {
    for (const [at, app, line] of [
      [`127.0.0.1:${plain.port}`, true, false],
      [`localhost:${plain.port}`, true, false],
      [`[::1]:${(six.address() as AddressInfo).port}`, true, false],
      [`furuta-lab.local:${plain.port}`, true, true],
      [`furuta-lab.example.ts.net:${plain.port}`, false, true],
    ] as const) {
      await page.navigate("about:blank");
      await page.navigate(`http://${at}/join#${CODE}`);
      assert.ok(await page.until(visible("open")), at);
      assert.equal(await page.ev(visible("app")), app, at);
      assert.equal(await page.ev(visible("plain")), line, at);
    }
  } finally {
    six.close();
  }
  // the line stands above Join, and the app's link is the same as over https
  await page.navigate("about:blank");
  await page.navigate(`http://furuta-lab.local:${plain.port}/join#${CODE}`);
  assert.ok(await page.until(visible("open")));
  assert.equal(await text("plain"), "Not encrypted: others on this network can read what you send.");
  assert.ok(
    await page.ev(
      `document.getElementById("plain").getBoundingClientRect().bottom <= document.getElementById("join").getBoundingClientRect().top`,
    ),
  );
  await shot("network");
  await page.ev(`HTMLAnchorElement.prototype.click = function () { (window.opened ||= []).push(this.href) }`);
  await page.ev(`document.getElementById("app").click()`);
  assert.ok(await page.until("window.opened"));
  assert.deepEqual(await page.ev("window.opened"), [`paperboat://join/furuta-lab.local:${plain.port}#${TICKET}`]);

  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  assert.equal(await page.ev("getComputedStyle(document.body).backgroundColor"), "rgb(21, 21, 21)");
  await page.send("Emulation.setEmulatedMedia", { features: [] });

  // over https nothing says it
  await open(CODE, { for: "guest" }, "open");
  assert.equal(await page.ev(visible("plain")), false);
});

test("on a phone: no Open in Paperboat, no keyboard up unasked, and the card fits", { skip: NO_CHROMIUM }, async () => {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 780,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  try {
    await open(CODE, { for: "guest" }, "open");
    assert.equal(await page.ev(`matchMedia("(pointer: coarse)").matches`), true);
    assert.equal(await page.ev(visible("app")), false);
    assert.notEqual(await focused(), "name");
    assert.equal(await page.ev(`getComputedStyle(document.getElementById("name")).fontSize`), "16px");
    const card = await page.ev<{ left: number; right: number }>(
      `document.querySelector("main").getBoundingClientRect().toJSON()`,
    );
    assert.ok(card.left >= 20 && card.right <= 370, JSON.stringify(card));
    await type("Jonas");
    await page.ev(`document.getElementById("name").focus()`);
    await type("Jonas");
    await shot("phone-guest");
    await open(CODE, { for: "guest", used: true });
    await shot("phone-used");
    await sleep(0);
  } finally {
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await page.send("Emulation.clearDeviceMetricsOverride");
  }
});
