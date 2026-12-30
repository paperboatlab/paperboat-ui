// The page and the server it came from: which server answers (each says who it is, with a new id each time it
// starts), whether another took its place or it stopped, `serverFetch`, which never talks to another, and one shared
// event stream per server. What the page knows is module-level state, one copy per page, in two maps keyed by the URL
// that names a server (its event stream, its socket, "/" for the page's own): `servers` (who answered, and whether it
// was replaced or stopped) and `streams` (one eventSocket per event stream, however many listen to it).
// `ServerGone.tsx` draws what the user sees when the server is gone.
import { type EventSocket, eventSocket } from "./eventSocket.ts";
import { sharedHubBase } from "./hubView.ts";

/** Listen to a server's event stream: `on` gets each event's JSON (one that isn't JSON is skipped); returns stop. */
export type Listen = (on: (event: any) => void) => () => void;

const streams = new Map<string, { source: EventSocket; handlers: Set<(e: any) => void>; unwatch: () => void }>();

/** The first event of each connection to a server's event stream: who the server is, a new `id` each time it starts.
 *  A page that heard one id, then another, was opened from a server that stopped: what answers on its port now is
 *  another (a new session of the app, or another Paperboat's), and knows nothing of what the page shows (QA of
 *  paperboat 0.5.0, U2 and Julix N1). A server that sends none is never taken for another. */
export type ServerHello = { type: "server"; id: string };

/** Per server (the URL that names it: its event stream, its socket, "/" for the page's own): the server the page was
 *  opened from, whether another took its place, and who to tell. */
const servers = new Map<string, { id?: string; replaced: boolean; stopped: boolean; watchers: Set<() => void> }>();
const serverAt = (url: string) => {
  let s = servers.get(url);
  if (!s) servers.set(url, (s = { replaced: false, stopped: false, watchers: new Set() }));
  return s;
};

/** Whether this page is a shared hub's, at the hub's own address. What answers there is that hub's share: another id is
 *  it started again (after an update, a crash or by hand), and the page goes on with it. */
const inSharedHub = () => sharedHubBase(globalThis.location?.pathname ?? "") !== undefined;

/** The page heard the server at `url` say who it is: a ServerHello's `id`, or the same said another way (a Simplicial
 *  station's hello, an answer's SERVER_HEADER). The first id is the page's own server; true while it is that one. Another
 *  id is another server on its port (simplicial#395, articula): false, then and from then on, and those watching are
 *  told once (`ServerGone` says so). In a shared hub's page another id is taken as the first was (inSharedHub). A stream
 *  or socket of the app's own calls it with each hello it hears. */
export function heardServer(url: string, id: string): boolean {
  const s = serverAt(url);
  if (s.replaced) return false;
  if (s.id === undefined || s.id === id || inSharedHub()) return (void (s.id = id), true);
  replace(url);
  return false;
}

/** Whether another server took the place of the page's at `url` (heardServer said so), or it stopped (serverStopped). */
export const serverReplaced = (url: string): boolean => serverAt(url).replaced;

/** Whether the page's server at `url` stopped with nothing in its place: its event stream broke, and nothing answers
 *  there (QA of Malachite 0.3.0, N2). It is gone as one replaced is (serverReplaced): whatever answers next is another. */
export const serverStopped = (url: string): boolean => serverAt(url).stopped;

function replace(url: string, stopped = false) {
  const s = serverAt(url);
  if (s.replaced) return;
  s.replaced = true;
  s.stopped = stopped;
  for (const w of [...s.watchers]) w();
  s.watchers.clear();
}

/** `on` once the server at `url` is another than the one the page was opened from (at once when it already is);
 *  returns stop. From then on nothing of the page's goes to it: `ServerGone` says so. */
export function onServerReplaced(on: () => void, url = "/events"): () => void {
  const s = serverAt(url);
  if (s.replaced) {
    on();
    return () => {};
  }
  s.watchers.add(on);
  return () => void s.watchers.delete(on);
}

/** The header that says which server: a server answers every request with its id in it, and refuses (409) one that
 *  names another id (`serverFetch` sends the id the page heard), so nothing the page asks reaches another server. */
export const SERVER_HEADER = "X-Paperboat-Server";

/** `fetch` from the page's own server, `url` naming it ("/" the server the page came from): it sends the id the page
 *  heard from that server (SERVER_HEADER, which another server refuses; none in a shared hub's page, whose share may
 *  have started again since) and hears the one its answer carries
 *  (heardServer). Once another server answered, it asks nothing more and throws, as it does with that answer. A server
 *  that says no id (an older one) is never taken for another. */
export async function serverFetch(input: string, init: RequestInit = {}, url = "/"): Promise<Response> {
  const s = serverAt(url);
  if (s.replaced) throw new Error("another server answers here now");
  const headers = new Headers(init.headers);
  if (s.id !== undefined && !inSharedHub()) headers.set(SERVER_HEADER, s.id);
  let r: Response;
  try {
    r = await fetch(input, { ...init, headers });
  } catch (e) {
    if ((e as Error)?.name !== "AbortError") askIfStopped(url);
    throw e;
  }
  const id = r.headers.get(SERVER_HEADER);
  if (id && !heardServer(url, id)) throw new Error("another server answers here now");
  return r;
}

/** The servers asked, now, whether they stopped (askIfStopped). */
const asking = new Set<string>();

/** A request to the page's server at `url` that nothing answered: a server with no event stream (Simplicial's page and
 *  its station, simplicial QA B4) is otherwise never found stopped, only replaced once another answers. Its address is
 *  asked again for a second (ASK_MS), as eventStream does: nothing all along is a server that stopped (ServerGone says
 *  so); any answer is the same server back, or another, which the next request's SERVER_HEADER says. Only for a server
 *  that said who it is, at an address the page can fetch (a path or http). A shared hub's share that doesn't answer is
 *  a lost connection (`NoConnection`), not a server that stopped. */
function askIfStopped(url: string) {
  const s = serverAt(url);
  if (s.id === undefined || s.replaced || asking.has(url) || inSharedHub() || !/^(\/|https?:)/.test(url)) return;
  asking.add(url);
  const until = Date.now() + ASK_MS;
  const ask = () =>
    void answerAt(url).then((what) => {
      if (what === "nothing" && Date.now() < until && !s.replaced) return void setTimeout(ask, ASK_EVERY_MS);
      asking.delete(url);
      if (what === "nothing") replace(url, true);
    });
  ask();
}

/** Who answers at `url`, a server's WebSocket, once the page's own socket to it ended and won't come back (Articula's):
 *  a socket every `everyMs` that hears its first message, the server's hello (ServerHello), and closes. Another id
 *  (heardServer is false: `ServerGone` says so) or `stop` ends it. Nothing is sent on it. */
export function watchServer(url: string, everyMs = 1000): () => void {
  let stopped = false,
    timer: ReturnType<typeof setTimeout> | undefined,
    ws: WebSocket | undefined;
  const again = () => {
    if (!stopped && !serverReplaced(url)) timer = setTimeout(look, everyMs);
  };
  const look = () => {
    let heard = false;
    try {
      ws = new WebSocket(url);
    } catch {
      return again();
    }
    const one = ws;
    one.onmessage = (m) => {
      if (heard) return;
      heard = true;
      let e: unknown;
      try {
        e = JSON.parse(String(m.data));
      } catch {
        e = undefined;
      }
      const hello = e as Partial<ServerHello> | null;
      if (!stopped && hello?.type === "server" && typeof hello.id === "string") heardServer(url, hello.id);
      one.close();
    };
    one.onclose = () => again();
  };
  look();
  return () => {
    stopped = true;
    clearTimeout(timer);
    if (ws && ws.readyState === 1 /* OPEN */) ws.close();
  };
}

/** What answers at an event stream's `url` now: nothing (a refused connection: its server stopped), an event stream
 *  (its server answers a plain request 426: the stream is read over a socket), or something else. */
async function answerAt(url: string): Promise<"nothing" | "stream" | "other"> {
  const ctl = new AbortController();
  try {
    const r = await fetch(url, { cache: "no-store", headers: { accept: "text/event-stream" }, signal: ctl.signal });
    return r.status === 426 ? "stream" : "other";
  } catch {
    return "nothing";
  } finally {
    ctl.abort();
  }
}

/** Whether anything answers at `url` now, whatever it says. */
export const answers = async (url: string) => (await answerAt(url)) !== "nothing";

/** How many times in a row a stream that ended for good is opened again while an event stream answers there, before
 *  the page takes it for another's. */
const REOPENS = 3;

/** How long a broken stream's address is asked what answers there, and how often, before the page decides its server
 *  stopped (nothing answers) or was replaced (something else does): a refusal of half a second, or two answers in a row
 *  that aren't an event stream (a 502 from a busy machine), are a blip of the same server (QA of Malachite 0.3.0, N3b);
 *  a server that stopped is still said within the second (N2). */
const ASK_MS = 1000,
  ASK_EVERY_MS = 200;

/** A server's Server-Sent Events at `url` (Julix's and Malachite's `/events`), over a WebSocket (eventSocket, which
 *  holds none of the six connections a browser has to an address): one for the page however many listen, closed when
 *  the last one stops; it reconnects by itself, to the same server only: another's hello (ServerHello) closes it for
 *  good. Once its server said who it was, a stream that breaks asks what answers there, again for a second while it
 *  isn't an event stream (ASK_MS): nothing is a server that stopped (serverStopped, QA of Malachite 0.3.0 N2: the window
 *  says so then, not when another server comes); a stream that ended for good though an event stream answers is opened
 *  again, its hello saying whose it is (one failed reconnect isn't another server, N3); anything else is not that server
 *  either. Each message is JSON; one that isn't is not ours and is skipped. */
export function eventStream(url = "/events"): Listen {
  return (on) => {
    const server = serverAt(url);
    let s = streams.get(url);
    if (!s && !server.replaced) {
      const handlers = new Set<(e: any) => void>();
      const mine: { source: EventSocket; handlers: Set<(e: any) => void>; unwatch: () => void } = {
        source: null!,
        handlers,
        unwatch: () => {},
      };
      let asking = false,
        reopened = 0;
      const open = () => {
        const source = eventSocket(url);
        mine.source = source;
        source.onmessage = (m) => {
          if (server.replaced) return;
          reopened = 0;
          let e: unknown;
          try {
            e = JSON.parse(m.data);
          } catch {
            return;
          }
          const hello = e as Partial<ServerHello> | null;
          if (hello?.type === "server" && typeof hello.id === "string") return void heardServer(url, hello.id);
          for (const h of handlers) h(e);
        };
        source.onerror = () => {
          if (server.id === undefined || server.replaced || asking) return; // a server that never said who it is: as before
          asking = true;
          const until = Date.now() + ASK_MS;
          const ask = () =>
            void answerAt(url).then((what) => {
              if (
                mine.source !== source ||
                server.replaced ||
                streams.get(url) !== mine ||
                source.readyState === 1 /* OPEN */
              ) {
                asking = false; // gone, or back by itself: its hello says whose it is
                return;
              }
              // nothing, or no event stream, for a moment yet: ask again before deciding (N3b)
              if (what !== "stream" && Date.now() < until) return void setTimeout(ask, ASK_EVERY_MS);
              asking = false;
              if (what === "nothing") return replace(url, true);
              if (source.readyState !== 2 /* CLOSED */) return; // reconnecting by itself: its hello says whose it is
              if (what === "stream" && reopened++ < REOPENS) {
                source.close();
                open();
              } else replace(url); // no event stream where its server had one: another app's server, or not one of ours
            });
          ask();
        };
      };
      open();
      mine.unwatch = onServerReplaced(() => mine.source.close(), url);
      streams.set(url, (s = mine));
    }
    if (!s) return () => {}; // another server's: nothing to hear
    const mine = s;
    mine.handlers.add(on);
    return () => {
      mine.handlers.delete(on);
      if (!mine.handlers.size) {
        mine.source.close();
        mine.unwatch();
        if (streams.get(url) === mine) streams.delete(url);
      }
    };
  };
}
