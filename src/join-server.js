// Server code, Node only, in plain JavaScript (its types are join-server.d.ts): the page a link to a shared hub opens,
// `<address>/join#XXXX-XXXX-XXXX` (`@paperboatlab/ui/join-server`). One page for every code: nothing of the link is in
// what the server sends, as the code stands after the `#`. The page reads it, takes it out of the address bar, asks
// `POST /join/look` what the link is worth and shows that; `POST /join` with a name takes it. Open in Paperboat asks
// `POST /join/ticket` for what the app is handed in place of the code. What the server says is written as text, never as
// HTML. Its one style and one script are allowed by their hashes; it asks only its own host.
import crypto from "node:crypto";
import fs from "node:fs";
import { inviteWords } from "./hub/inviteWords.js";
import { isLocalNetworkHost } from "./hub/localHost.js";
import {
  findFile,
  inlineWordmark,
  KIT_SRC,
  pageFonts,
  readCached,
  THEME_DARK,
  THEME_LIGHT,
  varsCss,
} from "./page-look.js";

/** Where the page is; under it `POST /join` `{ code, name }`, `/join/look` `{ code }` and `/join/ticket` `{ code, name }`. */
export const JOIN_PATH = "/join";

// tokens.css's, beside the Launcher's in page-look.js (the test holds them to it): the ground, the key's lines and
// corners, and the first person's disc, the host's
const LIGHT = {
  ...THEME_LIGHT,
  "--surface-sunken": "#e1e1dd",
  "--line-strong": "#9d9d97",
  "--line-ink": "#161616",
  "--radius-md": "8px",
  "--person-1": "#b0287c",
  "--text-on-person": "#ffffff",
};
const DARK = {
  ...THEME_DARK,
  "--surface-sunken": "#151515",
  "--line-strong": "#4a4a4a",
  "--line-ink": "#e3e3de",
  "--radius-md": "8px",
  "--person-1": "#f07fc0",
  "--text-on-person": "#161616",
};

const UI = '"Schibsted Grotesk",system-ui,sans-serif';
const CSS = `:root{color-scheme:light dark;${varsCss(LIGHT)}}
@media (prefers-color-scheme:dark){:root{${varsCss(DARK)}}}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:20px;background:var(--surface-sunken);color:var(--text);font:13px/1.45 ${UI}}
main{width:100%;max-width:340px;padding:28px;border:1px solid var(--line);border-radius:16px;background:var(--surface-panel);display:flex;flex-direction:column}
.logo{align-self:flex-start;color:var(--logo)}.logo svg{display:block;height:24px;width:auto}
h1{margin:16px 0 6px;font-size:24px;font-weight:600;line-height:1.2;overflow-wrap:anywhere}
p{margin:0}
form{display:flex;flex-direction:column;margin:0}
.by{display:flex;align-items:center;gap:7px;margin-bottom:18px;color:var(--text-muted);overflow-wrap:anywhere}
.disc{display:inline-grid;place-items:center;flex:none;width:16px;height:16px;border-radius:50%;background:var(--person-1);color:var(--text-on-person);font:600 9px/1 ${UI};text-transform:uppercase}
.says{margin-top:4px}.dim{color:var(--text-muted)}
.plain{margin-top:8px;font-size:12.5px}
h1[hidden]~#said,h1[hidden]~#open{margin-top:16px}
label{margin-bottom:6px;font-size:12.5px;font-weight:500}
input{width:100%;height:38px;margin-bottom:2px;padding:0 10px;border:0;border-radius:var(--radius-md);background:var(--surface-well);box-shadow:var(--well-shadow);color:inherit;font:500 12.5px "IBM Plex Mono",ui-monospace,monospace}
input:focus{outline:2px solid var(--focus);outline-offset:1px}
input[aria-invalid="true"]{outline:1.5px solid var(--danger)}
.err{margin-top:6px;color:var(--danger-text);font-size:12.5px}
.key{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:38px;margin-top:8px;padding:0 12px;border:1px solid var(--line-strong);border-radius:var(--radius-md);background:var(--surface-raised);box-shadow:var(--shadow-key);color:var(--text);font:500 13px ${UI};text-decoration:none;cursor:pointer}
.key:hover{border-color:var(--line-ink)}
.key:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.key.primary{background:color-mix(in srgb,var(--accent) var(--tint),var(--surface-raised));border-color:color-mix(in srgb,var(--accent) 40%,var(--surface-raised));color:var(--accent-text);font-weight:600}
.key.primary:hover{background:color-mix(in srgb,var(--accent) calc(var(--tint) + 6%),var(--surface-raised));border-color:var(--accent)}
.key:disabled,.key.primary:disabled:hover{opacity:.45;cursor:default;border-color:var(--line-strong)}
.key svg{width:16px;height:16px;flex:none}
#said .key{margin-top:18px}
@media (pointer:coarse){input{font-size:16px}.key{height:44px}}`;

/** The page's script: it runs in the browser, from this function's own text, so it uses nothing outside itself. What
 *  it and the Launcher's window both say comes in as `words`, inviteWords() written into the script beside it, and
 *  `isLocal` is isLocalNetworkHost, written beside it too. */
function page(words, isLocal) {
  const $ = (id) => document.getElementById(id);
  const form = $("open");
  const input = $("name");
  const join = $("join");
  const why = $("why");
  let code = "";
  let looked = {};
  let busy = false;
  let asked = 0;
  let waiting = 0;
  // the timer that keeps Join off after too many tries
  let held = 0;

  const tidy = (raw) => {
    const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return c.length === 12 ? `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}` : raw.slice(0, 40);
  };
  // the code is after the #, which no server sees: read at once, then out of the address bar (and kept in this tab's
  // history entry, so a reload still has it)
  const take = () => {
    const hash = location.hash.slice(1);
    if (hash) history.replaceState({ code: tidy(hash) }, "", location.pathname + location.search);
    return history.state?.code || "";
  };
  // why something that was asked for didn't come
  const failed = (status, otherwise) =>
    status === 429 ? words.errors.wait : status === 503 ? words.errors.away : otherwise;
  const hubUrl = (url) => (typeof url === "string" && /^\/h\/[A-Za-z0-9_-]+\/$/.test(url) ? url : "");
  const post = async (path, body) => {
    const stop = new AbortController();
    const late = setTimeout(() => stop.abort(), 60000);
    try {
      const r = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        redirect: "error",
        signal: stop.signal,
      });
      const data = await r.json().catch(() => null);
      return { status: r.status, data: data || {}, wait: Number(r.headers.get("Retry-After")) || 0 };
    } catch {
      return { status: 0, data: {}, wait: 0 };
    } finally {
      clearTimeout(late);
    }
  };

  const title = (hub) => {
    $("hub").textContent = hub || "";
    $("hub").hidden = !hub;
    document.title = hub ? `${hub} — Paperboat` : "Paperboat";
  };
  // a sentence or two in place of the form, with a key under them when there is something to press
  const say = (says, next, key) => {
    clearTimeout(waiting);
    form.hidden = true;
    $("said").hidden = false;
    $("says").textContent = says;
    $("next").textContent = next || "";
    $("next").hidden = !next;
    $("go").hidden = key !== "go";
    $("again").hidden = key !== "again";
  };
  const ended = (d) => {
    // a full hub keeps its name up; a link that is off says nothing of any hub
    if (d.state === "used") title(d.hub?.name);
    else if (d.state !== "full") title("");
    say(...words.over(d.state, d.by, d.for === "host"));
  };
  const open = (d) => {
    title(d.hub?.name);
    if (d.here) {
      const url = hubUrl(d.url);
      say("You are in this hub already.", "", url ? "go" : "");
      if (url) {
        $("go").href = url;
        location.replace(url);
      }
      return;
    }
    clearTimeout(waiting);
    $("said").hidden = true;
    form.hidden = false;
    const host = d.for === "host";
    $("host").hidden = !host;
    $("guest").hidden = host;
    if (!host) {
      $("by").textContent = d.by ? `${d.by} invites you` : "You are invited";
      $("disc").textContent = Array.from(d.by || "").find((c) => /[\p{L}\p{N}]/u.test(c)) || "?";
    }
    // said once, above Join, and it asks for nothing; on this computer's own address nobody else can read it
    const plain = location.protocol !== "https:";
    $("plain").hidden = !plain || /^(localhost|\[::1\]|127(\.\d{1,3}){3})$/.test(location.hostname);
    // the app takes an https address, and a plain one on the computer's own network only; a phone has no Paperboat
    $("app").hidden =
      (plain && !isLocal(location.hostname)) || matchMedia("(hover: none) and (pointer: coarse)").matches;
    $("app").disabled = false;
    // on a phone it would bring the keyboard up unasked
    if (!matchMedia("(pointer: coarse)").matches) input.focus();
  };
  // the look or the join didn't come through: said, with a key to try again, which waits as long as the server asks
  const retry = (says, wait) => {
    say(says, "", "again");
    $("again").disabled = wait > 0;
    if (wait > 0) waiting = setTimeout(() => ($("again").disabled = false), wait * 1000);
  };

  const look = async () => {
    const mine = ++asked;
    busy = false;
    clearTimeout(held);
    held = 0;
    join.disabled = !input.value.trim();
    join.textContent = words.join;
    why.hidden = true;
    if (!code) return ended({ state: "off" });
    clearTimeout(waiting);
    waiting = setTimeout(() => say("One moment…"), 600);
    const a = await post("/join/look", { code });
    if (mine !== asked) return; // another link came meanwhile
    clearTimeout(waiting);
    looked = a.data;
    if (a.status === 200 && a.data.state === "open") return open(a.data);
    if (a.status === 200 && (a.data.state === "used" || a.data.state === "off")) return ended(a.data);
    if (a.status === 429) return retry(words.errors.wait, a.wait);
    retry(failed(a.status, words.errors.unreached), 0);
  };

  const refuse = (text, field) => {
    why.textContent = text;
    why.hidden = false;
    if (field) {
      input.setAttribute("aria-invalid", "true");
      input.focus();
    }
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name || busy || held) return;
    busy = true;
    join.disabled = true;
    join.textContent = "Joining…";
    why.hidden = true;
    const a = await post("/join", { code, name });
    const url = hubUrl(a.data.url);
    if (a.status === 200 && url) return location.replace(url);
    busy = false;
    join.disabled = false;
    join.textContent = words.join;
    if (a.status === 429 && a.wait > 0) {
      join.disabled = true;
      held = setTimeout(() => {
        held = 0;
        join.disabled = !input.value.trim();
      }, a.wait * 1000);
    }
    const state = a.data.state;
    if (state === "used" || state === "off" || state === "full") return ended({ ...looked, ...a.data });
    if (a.status === 400 && a.data.error === "name") return refuse(words.errors.name, true);
    // the server couldn't write who joined, so nothing of it is kept
    if (a.data.error === "unwritten") return refuse(words.errors.unwritten);
    refuse(failed(a.status, words.errors.failed));
  });
  // Paperboat is handed a ticket, good once and for a minute, never the code: a link that the system gives a program is
  // one of its arguments, which every user of that computer can read
  $("app").addEventListener("click", async () => {
    const mine = asked;
    $("app").disabled = true;
    why.hidden = true;
    const a = await post("/join/ticket", { code, name: input.value.trim() });
    if (mine !== asked) return; // another link came meanwhile
    $("app").disabled = false;
    const ticket = typeof a.data.ticket === "string" && /^[A-Za-z0-9_-]+$/.test(a.data.ticket) ? a.data.ticket : "";
    if (ticket) {
      const link = document.createElement("a");
      link.href = `paperboat://join/${location.host}#${ticket}`;
      return link.click();
    }
    if (a.data.state === "used" || a.data.state === "off") return ended({ ...looked, ...a.data });
    refuse(failed(a.status, "Couldn't open Paperboat. Try again."));
  });
  input.addEventListener("input", () => {
    join.disabled = busy || !!held || !input.value.trim();
    input.removeAttribute("aria-invalid");
    if (!held) why.hidden = true;
  });
  $("again").addEventListener("click", look);
  // another link pasted into the same tab's address bar changes the # without loading the page again
  addEventListener("hashchange", () => {
    code = take();
    look();
  });
  addEventListener("pageshow", (e) => e.persisted && look());
  code = take();
  look();
}

const SCRIPT = `(${page})((${inviteWords})(), ${isLocalNetworkHost});`;
const hash = (text) => `'sha256-${crypto.createHash("sha256").update(text).digest("base64")}'`;

// The page is the same for everyone and every code: made once for each folder of assets
const pages = new Map();

function build(assetsDir) {
  const words = inviteWords();
  const dirs = assetsDir ? [assetsDir, KIT_SRC] : [KIT_SRC];
  // A <style> inside the wordmark would need a hash of its own: its face goes with the page's style, and its own
  // colours are left out (the page gives the colour)
  let face = "";
  const logo = inlineWordmark(dirs).replace(/<style>([\s\S]*?)<\/style>/g, (_, css) => {
    face += css.match(/@font-face\{[^}]*\}/)?.[0] ?? "";
    return "";
  });
  const mark = findFile(dirs, "marks/paperboat", /^favicon-16\.svg$/);
  const icon = mark ? readCached(`${mark}:icon`, () => fs.readFileSync(mark, "utf8").trim()) : "";
  const inline = icon.replace(/<style>[\s\S]*?<\/style>/, "").replace(/ (width|height)="16"/g, ' aria-hidden="true"');
  const style = `${pageFonts(dirs)}${face}\n${CSS}`;
  const link = icon ? `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(icon)}">` : "";
  const html = `<!doctype html>
<html lang="en" data-app="paperboat"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Paperboat</title>${link}<style>${style}</style></head>
<body><main><div class="logo">${logo}</div><h1 id="hub" hidden></h1>
<form id="open" hidden><p class="by" id="guest"><span class="disc" id="disc" aria-hidden="true"></span><span id="by"></span></p>
<p class="by" id="host" hidden>${words.host}</p>
<label for="name">${words.yourName}</label><input id="name" name="nickname" type="text" maxlength="30" autocomplete="off" autocapitalize="words" spellcheck="false">
<p class="err" id="why" role="alert" hidden></p>
<p class="plain dim" id="plain" hidden>${words.unencrypted}</p>
<button class="key primary" id="join" type="submit" disabled>${words.join}</button>
<button class="key" id="app" type="button" hidden>${inline}Open in Paperboat</button></form>
<div id="said" role="status" hidden><p class="says" id="says"></p><p class="says dim" id="next"></p>
<a class="key" id="go" hidden>Open the hub</a><button class="key" id="again" type="button" hidden>${words.tryAgain}</button></div>
<noscript><p class="says">This page needs JavaScript.</p></noscript></main>
<script>${SCRIPT}</script></body></html>
`;
  const csp = `default-src 'none'; script-src ${hash(SCRIPT)}; style-src ${hash(style)}; img-src data:; font-src data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`;
  return { html, csp };
}

const made = (assetsDir = "") => {
  let page = pages.get(assetsDir);
  if (!page) pages.set(assetsDir, (page = build(assetsDir)));
  return page;
};

/** The page, whatever the link. */
export function renderJoinPage(options = {}) {
  return made(options.assetsDir).html;
}

/** The headers that go with the page: its policy, no referrer, nothing kept, no frame around it. */
export function joinHeaders(options = {}) {
  return {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "content-security-policy": made(options.assetsDir).csp,
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
  };
}

/** Answers `GET /join` with the page. */
export function sendJoinPage(res, options = {}) {
  res.writeHead(200, joinHeaders(options));
  res.end(renderJoinPage(options));
}
