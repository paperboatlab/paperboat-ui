// A stand-in for the gateway that shares a hub, for the tests and pictures of the pages a link opens: the join page,
// `POST /join/look` and `POST /join`, with their cookie, their refusals and what they ask of a request that changes
// something (its own Origin, application/json, a Content-Length). The links are what a test gives it. `secure`: over
// https, with a key made as it starts and kept nowhere.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path_ from "node:path";
import { sendJoinPage } from "../src/join-server.js";

export const HUB = "5Sd1x7vQk2mN9pRtYb3cWg";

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
};

export type StandIn = {
  url: string;
  port: number;
  links: Map<string, Link>;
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
    if (req.method === "GET" && path === `/h/${HUB}/`) {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end("<!doctype html><title>In the hub</title><p id=in>In the hub</p>");
    }
    if (req.method === "POST" && (path === "/join/look" || path === "/join")) {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return answer(403, {});
      if (req.headers["content-type"] !== "application/json" || req.headers["content-length"] === undefined)
        return answer(415, {});
      const fields = Object.keys(body ?? {});
      const known = path === "/join" ? ["code", "name"] : ["code"];
      if (fields.some((f) => !known.includes(f))) return answer(400, {});
      const code = String(body?.code ?? "").toUpperCase();
      const link = links.get(code);
      const hub = { name: link?.hub ?? "Furuta Lab" };
      const by = link?.by ?? "Mika";
      const inHub = here && !!link && link.for === "guest";
      if (path === "/join/look") {
        if (link?.refuseLook) return refuse(link.refuseLook);
        if (!link) return answer(200, { state: "off" });
        if (link.used && !inHub) return answer(200, { state: "used", for: link.for, hub, by });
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
      if (!link) return answer(409, { state: "off" });
      if (!inHub) {
        if (link.refuse) return refuse(link.refuse);
        if (link.used) return answer(409, { state: "used" });
        const name = String(body?.name ?? "").trim();
        if (!name || name.length > 30) return answer(400, { error: "name" });
        link.used = true;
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
  return {
    url: `${secure ? "https" : "http"}://127.0.0.1:${port}`,
    port,
    links,
    asked,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}
