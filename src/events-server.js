// Server code, Node only, in plain JavaScript (its types are events-server.d.ts), part of `@paperboatlab/ui/app-server`:
// an event stream over a WebSocket, so that it holds none of the six connections a browser has to one address (the
// page's end is workspace/eventSocket.ts). `eventUpgrade` hands an upgrade to the server's own request handler with a
// response that writes to the socket: what the handler checks of a request it checks of the socket, and what it writes
// as `text/event-stream` arrives as it is. `socketOnly` refuses the same stream to a plain request.
import { createHash } from "node:crypto";
import { Writable } from "node:stream";
import { StringDecoder } from "node:string_decoder";

/** What marks a response of `eventUpgrade`'s, for any copy of this module. */
const SOCKET = Symbol.for("paperboat.eventSocket");
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
/** The longest frame taken from a page, which sends nothing but its close. */
const FRAME_MAX = 4096;

const TEXT = 1,
  CLOSE = 8,
  PING = 9,
  PONG = 10;

/** A whole frame from the server, unmasked. */
function frame(opcode, body) {
  const n = body.length;
  const head = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10);
  head[0] = 0x80 | opcode;
  if (n < 126) head[1] = n;
  else if (n < 65536) {
    head[1] = 126;
    head.writeUInt16BE(n, 2);
  } else {
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([head, body]);
}

const closing = (code) => frame(CLOSE, Buffer.from([code >> 8, code & 255]));

const refuse = (socket, status, reason) =>
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);

/** As much of a `ServerResponse` as a handler of an event stream uses. */
class EventResponse extends Writable {
  [SOCKET] = true;
  statusCode = 200;
  headersSent = false;
  #headers = new Map();
  #accept;
  #streaming = false;
  #left = false;
  #decoder = new StringDecoder("utf8");

  constructor(req, socket, accept) {
    super();
    this.req = req;
    this.socket = socket;
    this.#accept = accept;
    // a write after the end must not end the server, as it doesn't on a response
    this.on("error", () => {});
  }

  setHeader(name, value) {
    this.#headers.set(name.toLowerCase(), value);
    return this;
  }
  getHeader(name) {
    return this.#headers.get(name.toLowerCase());
  }
  hasHeader(name) {
    return this.#headers.has(name.toLowerCase());
  }
  removeHeader(name) {
    this.#headers.delete(name.toLowerCase());
  }
  writeHead(status, reason, headers) {
    this.statusCode = status;
    const said = (typeof reason === "string" ? headers : reason) ?? {};
    const pairs = Array.isArray(said)
      ? said.flatMap((name, i) => (i % 2 ? [] : [[name, said[i + 1]]]))
      : Object.entries(said);
    for (const [name, value] of pairs) this.setHeader(name, value);
    this.#answer();
    return this;
  }
  flushHeaders() {
    this.#answer();
  }
  addTrailers() {}
  setTimeout(ms, on) {
    this.socket.setTimeout(ms, on);
    return this;
  }

  /** The handshake, once the handler has said how it answers: an event stream goes on, anything else is a refusal the
   *  page hears as the close code. */
  #answer() {
    if (this.headersSent || this.destroyed) return;
    this.headersSent = true;
    this.socket.write(switching(this.#accept));
    const type = String(this.getHeader("content-type") ?? "");
    this.#streaming = this.statusCode === 200 && type.startsWith("text/event-stream");
    // the first message says that the stream is there, whenever its first event comes
    if (this.#streaming) this.socket.write(frame(TEXT, Buffer.from(":\n\n")));
    else this.socket.end(closing(4000 + (this.statusCode === 200 ? 404 : this.statusCode)));
  }

  _write(chunk, _encoding, done) {
    this.#answer();
    if (!this.#streaming || this.socket.writableEnded) return done(); // a refusal's body, or nobody is there
    const text = this.#decoder.write(chunk);
    if (!text) return done();
    // what a socket that went says of a write is heard as its close
    this.socket.write(frame(TEXT, Buffer.from(text)), () => done());
  }

  _final(done) {
    this.#answer();
    if (this.#streaming && !this.socket.writableEnded) this.socket.end(closing(1000));
    done();
  }

  _destroy(error, done) {
    if (this.writableFinished || this.#left) {
      // ended or closed: what was said last is let out, and a page that never answers is not waited for
      const late = setTimeout(() => this.socket.destroy(), 5000);
      late.unref();
      this.socket.once("close", () => clearTimeout(late));
    } else this.socket.destroy(); // cut, never ended as if whole
    // a request nothing read says "close" only when it is let go of, and a handler may wait for that
    this.req.destroy();
    done(error);
  }

  /** The page closed its end, or went. */
  left() {
    this.#left = true;
    if (!this.socket.writableEnded) this.socket.end(closing(1000));
    this.destroy();
  }
}

/** Reads what a page sends: its close and its pings. */
function listen(socket, head, res) {
  let input = Buffer.alloc(0);
  const take = (some) => {
    input = Buffer.concat([input, some]);
    while (input.length >= 2) {
      let length = input[1] & 127,
        at = 2;
      if (length === 126) {
        if (input.length < 4) return;
        length = input.readUInt16BE(2);
        at = 4;
      }
      // a page's frames are masked
      if (!(input[1] & 128) || length > FRAME_MAX) return void socket.destroy();
      if (input.length < at + 4 + length) return;
      const opcode = input[0] & 15;
      const body = Buffer.from(input.subarray(at + 4, at + 4 + length));
      for (let i = 0; i < body.length; i++) body[i] ^= input[at + (i % 4)];
      input = input.subarray(at + 4 + length);
      if (opcode === CLOSE) return res.left();
      if (opcode === PING && !socket.writableEnded) socket.write(frame(PONG, body));
    }
  };
  socket.on("data", take);
  if (head?.length) take(head);
}

/** The accept word of the upgrade `req`'s handshake; null, having refused it, for what is no WebSocket or a page of
 *  another origin than the request's host, as no browser keeps one from opening a socket. */
function accepted(req, socket) {
  socket.on("error", () => {});
  const key = req.headers["sec-websocket-key"];
  if (req.method !== "GET" || req.headers.upgrade?.toLowerCase() !== "websocket" || !key)
    return void refuse(socket, 400, "Bad Request") ?? null;
  const { origin, host = "" } = req.headers;
  if (origin !== undefined && /^https?:\/\/(.+)$/i.exec(origin)?.[1].toLowerCase() !== host.toLowerCase())
    return void refuse(socket, 403, "Forbidden") ?? null;
  return createHash("sha1")
    .update(key + GUID)
    .digest("base64");
}

const switching = (accept) =>
  `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`;

/** A socket the server says texts on and hears nothing from but its end: the upgrade `req` answered, `gone` called once
 *  when the page closes it or goes. Null for an upgrade that was refused. */
export function textSocket(req, socket, head, gone) {
  const accept = accepted(req, socket);
  if (accept === null) return null;
  let there = true;
  const left = () => {
    if (!there) return;
    there = false;
    if (!socket.writableEnded) socket.end(closing(1000));
    // a page that never answers is not waited for
    setTimeout(() => socket.destroy(), 5000).unref();
    gone();
  };
  socket.on("end", left);
  socket.on("close", left);
  socket.setNoDelay(true);
  socket.setTimeout(0);
  socket.write(switching(accept));
  listen(socket, head, { left });
  return {
    send(text) {
      if (there && !socket.writableEnded) socket.write(frame(TEXT, Buffer.from(text)));
    },
  };
}

/** Answers the upgrade `req` for an event stream: `handle` is the server's own request handler, and gets the upgrade as
 *  its `GET` request with a response that writes to the socket. A page of another origin than the request's host is
 *  refused here, as no browser keeps one from opening a socket. */
export function eventUpgrade(req, socket, head, handle) {
  const accept = accepted(req, socket);
  if (accept === null) return;
  // `Last-Event-ID` comes in the address (eventSocket): the handler reads it where it always has
  const url = new URL(req.url ?? "/", "http://localhost");
  const last = url.searchParams.get("last-event-id");
  if (last !== null) {
    url.searchParams.delete("last-event-id");
    req.url = url.pathname + url.search;
    if (/^[ -~]{1,256}$/.test(last)) req.headers["last-event-id"] = last;
  }
  const res = new EventResponse(req, socket, accept);
  socket.on("end", () => res.left());
  socket.on("close", () => res.left());
  socket.setNoDelay(true);
  socket.setTimeout(0);
  listen(socket, head, res);
  req.push(null); // a GET has no body: what reads one finds its end
  handle(req, res);
}

/** An upgraded socket (an event stream's, or any other) is none of the connections `server.closeAllConnections()`
 *  closes, yet `close()` waits for it: from this call on it closes them too. */
export function closeUpgraded(server) {
  const upgraded = new Set();
  server.on("upgrade", (_, socket) => {
    upgraded.add(socket);
    socket.once("close", () => upgraded.delete(socket));
  });
  const closeAll = server.closeAllConnections.bind(server);
  server.closeAllConnections = () => {
    closeAll();
    for (const socket of upgraded) socket.destroy();
  };
}

/** True, having answered 426, for a plain request to an event stream: it is read over a WebSocket only. A handler calls
 *  it once it has checked the request, and before it writes the stream. */
export function socketOnly(res) {
  if (res[SOCKET]) return false;
  res.writeHead(426, { upgrade: "websocket", "content-type": "text/plain; charset=utf-8" });
  res.end("An event stream is read over a WebSocket.");
  return true;
}
