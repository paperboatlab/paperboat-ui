// The types of events-server.js (Node only, part of `@paperboatlab/ui/app-server`).
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";

/** Answers the upgrade `req` for an event stream, in a server's `upgrade` listener: `handle` is the server's own request
 *  handler, and gets the upgrade as its `GET` request with a response that writes to the socket. What it writes as
 *  `text/event-stream` arrives as it is; any other answer is the socket's close code, 4000 plus the status. A page of
 *  another origin than the request's host is refused. */
export function eventUpgrade(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  handle: (req: IncomingMessage, res: ServerResponse) => unknown,
): void;

/** An upgraded socket is none of the connections `server.closeAllConnections()` closes, yet `close()` waits for it:
 *  from this call on it closes them too. Call it once, on a server that takes upgrades. */
export function closeUpgraded(server: Server): void;

/** True, having answered 426, for a plain request to an event stream: it is read over a WebSocket only. A handler calls
 *  it once it has checked the request, and before it writes the stream. */
export function socketOnly(res: ServerResponse): boolean;
