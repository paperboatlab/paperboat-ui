// A stand-in for the gateway that shares a hub, for the tests and pictures of the pages a link opens and of its People:
// the join page, `POST /join/look` and `POST /join`, the requests under `/h/<id>/auth/`, with their cookie, their
// refusals and what they ask of a request that changes something (its own Origin and application/json; a
// Content-Length for one with a body). The links and the people are what a test gives it; `serve` names a folder whose
// files are the hub's page. `secure`: over https, with a key made as it starts and kept nowhere.
import "./ownFolders.ts";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path_ from "node:path";
import type { HubInvitation, HubPerson } from "../src/hub/peopleModel.ts";
import { sendJoinPage } from "../src/join-server.js";

export const HUB = "5Sd1x7vQk2mN9pRtYb3cWg";
/** The ticket the stand-in hands the app. */
export const TICKET = "kT3_wQ9-bZ2mR7xLp4VdA";

/** A link the stand-in knows, by its code. */
export type Link = {
  for: "guest" | "host";
  hub?: string;
  by?: string;
  may?: "edit" | "run";
  /** Used already (a one-person link). */
  used?: boolean;
  /** What `POST /join` answers in place of taking the link: a full hub, a name it won't have, a wait. */
  refuse?: { status: number; body: object; retryAfter?: number };
  /** What `/join/look` answers in place of the link: a wait after wrong codes. */
  refuseLook?: { status: number; body: object; retryAfter?: number };
  /** What `/join/ticket` answers in place of a ticket. */
  refuseTicket?: { status: number; body: object; retryAfter?: number };
  /** The invitation in People that this is the link of. */
  invitation?: string;
};

/** The hub's People, and who the requests under `auth/` come from. */
export type StandInPeople = {
  me: string;
  people: HubPerson[];
  invitations: HubInvitation[];
  /** The viewer was taken out: every request says who did it. */
  gone?: { by: string };
  /** No change can be written: each is answered so. */
  unwritten?: boolean;
};

export type StandIn = {
  url: string;
  port: number;
  links: Map<string, Link>;
  people: StandInPeople;
  /** The folder the hub's page is served from (`page.html` and what it loads). */
  serve?: string;
  /** Every request seen, newest last. */
  asked: { method: string; path: string; body: unknown; headers: http.IncomingHttpHeaders }[];
  close: () => Promise<void>;
};

const read = (req: http.IncomingMessage) =>
  new Promise<string>((done) => {
    let text = "";
    req.on("data", (d) => (text += d));
    req.on("end", () => done(text));
  });

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
};
const DAY = 86_400_000;
const LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
const newCode = () =>
  [0, 1, 2]
    .map(() => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join(""))
    .join("-");

/** A self-signed key for this run only (openssl makes it): the browser is told to take it. */
function throwawayKey() {
  const dir = fs.mkdtempSync(path_.join(os.tmpdir(), "stand-in-"));
  try {
    const [key, cert] = [path_.join(dir, "key.pem"), path_.join(dir, "cert.pem")];
    const ask = [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=furuta-lab.example.ts.net",
    ];
    execFileSync("openssl", [...ask, "-keyout", key, "-out", cert], { stdio: "ignore" });
    return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function standIn({ secure = false } = {}): Promise<StandIn> {
  const links = new Map<string, Link>();
  const asked: StandIn["asked"] = [];
  const sessions = new Set<string>();
  const state: StandInPeople = { me: "", people: [], invitations: [] };
  const out: Pick<StandIn, "serve"> = {};
  let made = 0;
  /** The invitation each person joined with. */
  const came = new Map<string, string>();
  const until = (days: number | null) => (days === null ? null : new Date(Date.now() + days * DAY).toISOString());
  // as the gateway answers: the open invitations only (a link for one person that was used isn't one), and for the host
  // each person says which one they came with, while it is there
  const isOpen = (i: HubInvitation) => (i.many || !i.used) && !(i.until && Date.parse(i.until) < Date.now());
  const withCame = (p: HubPerson) => {
    const id = came.get(p.id);
    return id && state.invitations.some((i) => i.id === id) ? { ...p, came: id } : p;
  };

  /** The requests under `/h/<id>/auth/`: what they answer, or undefined for one there is none of. */
  const auth = (req: http.IncomingMessage, what: string, body: any): [number, object?] | undefined => {
    if (state.gone) return [401, { gone: state.gone }];
    if (req.method !== "GET") {
      // a change needs the gateway's own Origin and says its type, also without a body
      if (!req.headers.origin || new URL(req.headers.origin).host !== req.headers.host) return [403, {}];
      if (req.headers["content-type"] !== "application/json") return [415, {}];
      if (req.headers["transfer-encoding"]) return [411, {}];
      if (state.unwritten) return [500, { error: "unwritten" }];
    }
    const me = state.people.find((p) => p.id === state.me);
    if (!me) return [401, {}];
    const host = me.role === "host";
    const [kind, id] = what.split("/");
    const known = (fields: string[]) => Object.keys(body ?? {}).every((f) => fields.includes(f));
    if (req.method === "GET" && what === "people") {
      const people = host ? state.people.map(withCame) : state.people;
      return [200, { me: me.id, people, invitations: host ? state.invitations.filter(isOpen) : [] }];
    }
    if (req.method === "POST" && what === "leave") return [204];
    if (!host) return [403, {}];
    if (kind === "invitations" && req.method === "POST" && !id) {
      if (!known(["many", "may", "days"])) return [400, {}];
      const code = newCode();
      const i: HubInvitation = {
        id: `i${++made}`,
        link: `https://furuta-lab.example.ts.net/join#${code}`,
        many: !!body.many,
        may: body.may,
        until: until(body.days),
        used: 0,
        looked: false,
      };
      state.invitations.push(i);
      links.set(code, { for: "guest", may: i.may, invitation: i.id });
      return [200, i];
    }
    if (kind === "invitations" && id) {
      const i = state.invitations.find((x) => x.id === id);
      if (!i) return [404, {}];
      if (req.method === "DELETE") {
        state.invitations.splice(state.invitations.indexOf(i), 1);
        for (const [code, link] of links) if (link.invitation === id) links.delete(code);
        return [204];
      }
      if (req.method === "PATCH") {
        if (!known(["many", "may", "days"])) return [400, {}];
        if (body.many !== undefined) i.many = body.many;
        if (body.may !== undefined) i.may = body.may;
        if (body.days !== undefined) i.until = until(body.days);
        return [200, i];
      }
    }
    if (kind === "people" && id) {
      const p = state.people.find((x) => x.id === id);
      if (!p) return [404, {}];
      if (p.role === "host") return [403, {}];
      if (req.method === "DELETE") {
        state.people.splice(state.people.indexOf(p), 1);
        // the link they came with, when it is for several people, still lets people in
        const link = state.invitations.find((i) => i.id === came.get(p.id));
        return link?.many ? [200, { invitation: link }] : [204];
      }
      if (req.method === "PATCH") {
        if (!known(["may"])) return [400, {}];
        p.may = body.may;
        return [200, p];
      }
    }
    return undefined;
  };

  const handle = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    const text = await read(req);
    let body: any;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = text;
    }
    asked.push({ method: req.method ?? "", path, body, headers: req.headers });
    const answer = (status: number, data: object, headers: Record<string, string | string[]> = {}) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
      res.end(JSON.stringify(data));
    };
    const refuse = (r: NonNullable<Link["refuse"]>) =>
      answer(r.status, r.body, r.retryAfter ? { "retry-after": String(r.retryAfter) } : {});
    const here = (req.headers.cookie ?? "").split(/; */).some((c) => sessions.has(c.split("=")[1] ?? ""));

    if (req.method === "GET" && path === "/join") return sendJoinPage(res);
    const under = path.startsWith(`/h/${HUB}/`) ? path.slice(`/h/${HUB}/`.length) : undefined;
    if (under?.startsWith("auth/")) {
      const a = auth(req, under.slice("auth/".length), body);
      if (!a) return answer(404, {});
      if (a[0] !== 204) return answer(a[0], a[1]!);
      res.writeHead(204, { "cache-control": "no-store" });
      return res.end();
    }
    if (req.method === "GET" && under !== undefined) {
      const file = out.serve && path_.join(out.serve, path_.basename(under) || "page.html");
      if (file && fs.existsSync(file)) {
        res.writeHead(200, { "content-type": TYPES[path_.extname(file)] ?? "application/octet-stream" });
        return res.end(fs.readFileSync(file));
      }
      if (under) return answer(404, {});
      res.writeHead(200, { "content-type": "text/html" });
      return res.end("<!doctype html><title>In the hub</title><p id=in>In the hub</p>");
    }
    if (req.method === "POST" && (path === "/join/look" || path === "/join" || path === "/join/ticket")) {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return answer(403, {});
      if (req.headers["content-type"] !== "application/json" || req.headers["content-length"] === undefined)
        return answer(415, {});
      const fields = Object.keys(body ?? {});
      const known = path === "/join/look" ? ["code"] : ["code", "name"];
      if (fields.some((f) => !known.includes(f))) return answer(400, {});
      const code = String(body?.code ?? "").toUpperCase();
      const link = links.get(code);
      const hub = { name: link?.hub ?? "Furuta Lab" };
      const by = link?.by ?? "Mika";
      const inHub = here && !!link && link.for === "guest";
      const invitation = state.invitations.find((i) => i.id === link?.invitation);
      if (path === "/join/look") {
        if (link?.refuseLook) return refuse(link.refuseLook);
        if (!link) return answer(200, { state: "off" });
        if (link.used && !inHub) return answer(200, { state: "used", for: link.for, hub, by });
        if (invitation && !inHub) invitation.looked = true;
        return answer(200, {
          state: "open",
          for: link.for,
          hub,
          by,
          may: link.may ?? "edit",
          here: inHub,
          ...(inHub ? { url: `/h/${HUB}/` } : {}),
        });
      }
      if (path === "/join/ticket") {
        if (link?.refuseTicket) return refuse(link.refuseTicket);
        if (!link) return answer(200, { state: "off" });
        if (link.used && !inHub) return answer(200, { state: "used", for: link.for, hub, by });
        return answer(200, { ticket: TICKET });
      }
      if (!link) return answer(409, { state: "off" });
      if (!inHub) {
        if (link.refuse) return refuse(link.refuse);
        if (link.used) return answer(409, { state: "used" });
        const name = String(body?.name ?? "").trim();
        if (!name || name.length > 30) return answer(400, { error: "name" });
        link.used = !invitation?.many;
        if (invitation) {
          invitation.used++;
          came.set(`p${++made}`, invitation.id);
          state.people.push({
            id: `p${made}`,
            name,
            color: state.people.length + 1,
            role: "guest",
            may: invitation.may,
            here: [{ app: "malachite", file: null }],
            seen: new Date().toISOString(),
            via: "browser",
          });
        }
      }
      const token = `s${sessions.size + 1}`;
      sessions.add(token);
      const cookie = (p: string) => `pb_${HUB}=${token}; Path=${p}; HttpOnly; SameSite=Lax`;
      return answer(200, { url: `/h/${HUB}/` }, { "set-cookie": [cookie(`/h/${HUB}/`), cookie("/join")] });
    }
    answer(404, {});
  };
  const server = secure ? https.createServer(throwawayKey(), handle) : http.createServer(handle);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const port = (server.address() as AddressInfo).port;
  return Object.assign(out, {
    url: `${secure ? "https" : "http"}://127.0.0.1:${port}`,
    port,
    links,
    people: state,
    asked,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  });
}
