// A server's event stream over a WebSocket at the stream's own address, in `EventSource`'s shape. A browser keeps six
// requests open to one address over HTTP/1.1, all its windows together, and an `EventSource` holds one for as long as it
// is open: with enough of them a save waits for good. A socket counts against none. The server sends the stream's own
// text (`data:`, `event:`, `id:`, `retry:` lines), a message for each write (`eventUpgrade` in app-server), and says a
// status it refuses with as the close code 4000 plus that status.

/** What of an `EventSource` a page uses. */
export type EventSocket = {
  /** 0 connecting, 1 open, 2 closed for good. */
  readonly readyState: number;
  onopen: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onerror: (() => void) | null;
  addEventListener(type: string, listener: (event: { data: string }) => void): void;
  close(): void;
};

/** How long after a stream breaks it is opened again, until its server says (`retry:`): a browser's own. */
const RETRY_MS = 3000;

/** The event stream at `url`, opened again when it breaks, as an `EventSource` is, and closed for good when its server
 *  refuses it. */
export function eventSocket(url: string): EventSocket {
  let state = 0,
    retry = RETRY_MS,
    lastId = "",
    socket: WebSocket | undefined,
    again: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Map<string, Set<(event: { data: string }) => void>>();
  const stream: EventSocket = {
    get readyState() {
      return state;
    },
    onopen: null,
    onmessage: null,
    onerror: null,
    addEventListener(type, listener) {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
    },
    close() {
      state = 2;
      clearTimeout(again);
      socket?.close();
    },
  };
  const tell = (type: string, data = "") => {
    if (type === "open") stream.onopen?.();
    else if (type === "error") stream.onerror?.();
    else if (type === "message") stream.onmessage?.({ data });
    for (const listener of listeners.get(type) ?? []) listener({ data });
  };
  const lost = (next: 0 | 2) => {
    state = next;
    tell("error");
    if (state === 0) again = setTimeout(dial, retry); // unless what heard of it closed it
  };
  /** Whether the address refuses the stream and will again: a browser hides what a handshake was answered with, so the
   *  address is asked. Nothing there is a server on its way back; 426 is one that takes a socket. */
  const refused = async () => {
    const ctl = new AbortController();
    try {
      const r = await fetch(url, { cache: "no-store", headers: { accept: "text/event-stream" }, signal: ctl.signal });
      return r.status !== 426;
    } catch {
      return false;
    } finally {
      ctl.abort();
    }
  };
  function dial() {
    const at = new URL(url, location.href);
    at.protocol = at.protocol === "https:" ? "wss:" : "ws:";
    // a socket sends no header of the page's: the id an EventSource would send as `Last-Event-ID` goes in the address
    if (lastId) at.searchParams.set("last-event-id", lastId);
    let rest = "",
      data = "",
      type = "";
    const one = new WebSocket(at.href);
    socket = one;
    one.onmessage = (message) => {
      if (state === 2) return;
      // the server's first message says that it has the stream
      if (state === 0) {
        state = 1;
        tell("open");
      }
      const lines = (rest + String(message.data)).split(/\r\n|\n|\r(?!$)/);
      rest = lines.pop()!;
      for (const line of lines) {
        if (stream.readyState === 2) return; // what heard an event closed it
        if (!line) {
          if (data) tell(type || "message", data.slice(0, -1));
          data = type = "";
          continue;
        }
        const colon = line.indexOf(":");
        const field = colon < 0 ? line : line.slice(0, colon);
        const value = colon < 0 ? "" : line.slice(line[colon + 1] === " " ? colon + 2 : colon + 1);
        if (field === "data") data += `${value}\n`;
        else if (field === "event") type = value;
        else if (field === "id") lastId = value;
        else if (field === "retry" && /^\d+$/.test(value)) retry = Number(value);
      }
    };
    one.onclose = ({ code }) => {
      if (state === 2) return;
      if (code >= 4000) return lost(2);
      if (state === 1) return lost(0);
      void refused().then((no) => {
        if (stream.readyState !== 2 && socket === one) lost(no ? 2 : 0);
      });
    };
  }
  dial();
  return stream;
}
