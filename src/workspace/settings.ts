// Every Paperboat setting, declared once (paperboat-ui#124): $PAPERBOAT_HOME/settings.json holds them for every app
// and the Launcher, keyed as here ("theme", "malachite.noteSize"). The file is read through this schema (a value it
// doesn't take falls back to its default), written as a patch of the keys that changed (last writer wins per key),
// and the Settings pane draws its rows from it. A new setting is one entry below; no app changes.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Theme } from "../theme.tsx";
import { SCALES, type Scale } from "../scale.ts";
import { KEEP_MINUTES, KEEP_MINUTES_MAX, OPEN_MODES, type OpenMode } from "./morph.ts";
import { FONTS, FONT_SIZES, KEYMAP_CHOICES, LINE_HEIGHTS, TAB_SIZES, px } from "../editor/sizes.ts";

type Value = string | number | boolean | Record<string, unknown>;
export type SettingSpec = {
  key: string;
  default: Value;
  /** It takes one of these… */
  values?: readonly Value[];
  /** …or a number in this range (a boolean default takes true or false). */
  range?: readonly [number, number];
  /** Settings' page it shows on: "general" (every app and the Launcher) or an app's own (its manifest name). */
  page: string;
  label: string;
  hint?: string;
  /** Words for `values` (Segmented), in their order. */
  labels?: readonly string[];
  /** The heading it sits under on its page; rows with the same one share it. */
  section: string;
  /** "theme": the theme's miniature windows, not a row. */
  view?: "theme";
  /** When a change takes effect, for the docs: at once (every app follows the file live), the next run, or after a
   *  restart. Left out: not said. */
  applies?: "now" | "next run" | "restart";
  /** Where this setting was kept before (this page's localStorage keys): moved into the file once. */
  legacy?: readonly string[];
};

export const SETTINGS = [
  {
    key: "theme",
    applies: "now",
    default: "system",
    values: ["light", "dark", "system"] satisfies readonly Theme[],
    page: "general",
    section: "Theme",
    view: "theme",
    label: "Theme",
    hint: "Applies to every Paperboat app",
    legacy: ["paperboat.theme", "articula.theme"],
  },
  {
    key: "scale",
    applies: "now",
    default: 1,
    values: SCALES,
    page: "general",
    section: "Size",
    label: "Interface scale",
    hint: "Applies to every Paperboat app",
    labels: ["Compact 75 %", "Default 100 %", "Large 125 %"],
    legacy: ["paperboat.scale", "articula.scale"],
  },
  {
    key: "open",
    applies: "now",
    default: "morph",
    values: OPEN_MODES,
    page: "general",
    section: "Other apps",
    label: "Open other apps' files",
    labels: ["Morph in this window", "New window"],
    hint: "Morph: this window turns into the other app. The dock or taskbar keeps the icon of the app the window was opened as; the title and the window's icon follow. Applies to every Paperboat app",
  },
  {
    key: "keepMinutes",
    applies: "now",
    default: KEEP_MINUTES,
    range: [0, KEEP_MINUTES_MAX],
    page: "general",
    section: "Other apps",
    label: "Keep the previous app running",
    hint: "Minutes the app a window morphed away from keeps running, so switching back is quick. 0 stops it at once; a day at most",
  },
  // the editor's (every app with an editor): drawn by the kit's EditorSettingsPane, read by editorOf
  { key: "editor.theme", applies: "now", default: "fleet", page: "editor", section: "Look", label: "Theme" },
  {
    key: "editor.font",
    applies: "now",
    default: "mono",
    values: FONTS.map((f) => f.value),
    labels: FONTS.map((f) => f.label),
    page: "editor",
    section: "Look",
    label: "Font",
  },
  // the sizes Settings offers are the ones the file takes (editor/sizes.ts)
  {
    key: "editor.fontSize",
    applies: "now",
    default: 12.5,
    values: FONT_SIZES,
    labels: FONT_SIZES.map(px),
    page: "editor",
    section: "Look",
    label: "Size",
  },
  {
    key: "editor.lineHeight",
    applies: "now",
    default: 20,
    values: LINE_HEIGHTS,
    labels: LINE_HEIGHTS.map(px),
    page: "editor",
    section: "Look",
    label: "Line height",
  },
  {
    key: "editor.keymap",
    applies: "now",
    default: "standard",
    values: KEYMAP_CHOICES.map((k) => k.value),
    labels: KEYMAP_CHOICES.map((k) => k.label),
    page: "editor",
    section: "Typing",
    label: "Keys",
    hint: "Vim and Helix show their mode and the : line under the code; :w saves",
  },
  {
    key: "editor.tabSize",
    applies: "now",
    default: 4,
    values: TAB_SIZES,
    page: "editor",
    section: "Typing",
    label: "Tab size",
  },
  { key: "editor.wrap", applies: "now", default: false, page: "editor", section: "Typing", label: "Wrap lines" },
  {
    key: "editor.autocomplete",
    applies: "now",
    default: true,
    page: "editor",
    section: "Typing",
    label: "Autocomplete",
  },
  { key: "editor.brackets", applies: "now", default: true, page: "editor", section: "Typing", label: "Close brackets" },
  { key: "editor.lint", applies: "now", default: true, page: "editor", section: "Typing", label: "Lint" },
  {
    key: "editor.previewTabs",
    applies: "now",
    default: true,
    page: "editor",
    section: "Tabs",
    label: "Preview tabs",
    hint: "A file you open to look at shows in one italic tab, and the next one takes its place; an edit or a double click keeps it",
  },
  // the user's own editor themes, by name: a base and the colours it changes (ThemeSpec)
  { key: "editor.themes", applies: "now", default: {}, page: "editor", section: "Look", label: "Your themes" },
  {
    key: "malachite.noteSize",
    applies: "now",
    default: 1,
    values: [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6],
    page: "malachite",
    section: "Note text",
    label: "Note text size",
    hint: "Ctrl = and Ctrl - in a note, or the size in its foot",
    labels: ["80 %", "90 %", "100 %", "110 %", "125 %", "140 %", "160 %"],
    legacy: ["malachite.noteSize"],
  },
  {
    key: "malachite.files",
    applies: "now",
    default: "important",
    values: ["important", "all"],
    page: "malachite",
    section: "Files",
    label: "Files shows",
    hint: "Important: the hub's notes and what they use; All: every file in the hub",
    labels: ["Important", "All"],
    legacy: ["malachite.files"],
  },
  {
    key: "simplicial.minimap",
    applies: "now",
    default: true,
    page: "simplicial",
    section: "Canvas",
    label: "Minimap",
    hint: "The small map of the whole flow, at the Flow's corner",
    legacy: ["simplicial.minimap"],
  },
  {
    key: "launcher.updates",
    default: "off",
    values: ["off", "ask"],
    page: "launcher",
    section: "Updates",
    label: "Automatic updates",
    hint: "Check and ask: looks for a newer release at start and every six hours, and asks before it installs. Nothing installs on its own",
    labels: ["Off", "Check and ask"],
    legacy: ["paperboat.launcher.updates"],
  },
] as const satisfies readonly SettingSpec[];

/** `settings.json` as read: every setting in SETTINGS, its default where the file has none (or one it doesn't take). */
/** `rev`: the file's change count (`paperboat settings set` adds one), so of two copies the newer is known. */
export type SharedSettings = {
  version: 1;
  rev: number;
  theme: Theme;
  scale: Scale;
  open: OpenMode;
  keepMinutes: number;
} & Record<string, Value>;

const spec = (key: string): SettingSpec | undefined => (SETTINGS as readonly SettingSpec[]).find((s) => s.key === key);
/** Whether `s` takes `v`. */
export function takes(s: SettingSpec, v: unknown): v is Value {
  if (s.values) return s.values.includes(v as Value);
  if (s.range) return typeof v === "number" && Number.isFinite(v) && v >= s.range[0] && v <= s.range[1];
  if (typeof s.default === "object") return !!v && typeof v === "object" && !Array.isArray(v);
  return typeof v === typeof s.default;
}

export function parseSettings(v: unknown): SharedSettings {
  const raw = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const out: Record<string, Value> = {};
  for (const s of SETTINGS as readonly SettingSpec[])
    out[s.key] = takes(s, raw[s.key]) ? (raw[s.key] as Value) : s.default;
  const rev = Number.isInteger(raw.rev) ? (raw.rev as number) : 0;
  return { ...out, version: 1, rev } as SharedSettings;
}

/** The patch a change makes: only its key, or nothing when the schema doesn't take it. */
export function settingPatch(key: string, value: unknown): Record<string, Value> {
  const s = spec(key);
  return s && takes(s, value) ? { [key]: value } : {};
}

/** The one-time move from where a page kept a setting before (`read`: this page's localStorage): each setting the
 *  file doesn't hold yet, from its first old key that has a value the schema takes. `found`: the old keys to drop. */
export function legacyPatch(
  raw: unknown,
  read: (key: string) => unknown,
): { patch: Record<string, Value>; found: string[] } {
  const file = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const patch: Record<string, Value> = {},
    found: string[] = [];
  for (const s of SETTINGS as readonly SettingSpec[]) {
    for (const k of (s as SettingSpec).legacy ?? []) {
      const v = read(k);
      if (v === undefined) continue;
      found.push(k);
      if (!(s.key in file) && !(s.key in patch) && takes(s, v)) patch[s.key] = v;
    }
  }
  return { patch, found };
}

const localValue = (k: string): unknown => {
  try {
    const t = localStorage.getItem(k);
    if (t === null) return undefined;
    try {
      return JSON.parse(t);
    } catch {
      return t;
    }
  } catch {
    return undefined;
  }
};

/** Where an app's page reads and writes settings.json: its server's GET and PUT /api/settings, and (`watch`) the
 *  file as it is each time it changes (the server watches it and pushes it to the page). */
export type SettingsIO = {
  get: () => Promise<unknown>;
  /** Settings the app kept elsewhere before (its TOML's editor), as a patch: moved into the file once, for keys it lacks. */
  legacy?: () => Promise<Record<string, Value>>;
  /** That old place's name ("julix.toml"): once it is moved, settings.json says so (`moved.<name>`) and it is never read
   *  again, so what the user changes or removes after (a theme) stays changed. */
  legacyName?: string;
  /** Resolves with the file as written. One that hasn't answered in `timeoutMs` (15 s) counts as failed. */
  put: (patch: Record<string, Value>) => Promise<unknown>;
  timeoutMs?: number;
  /** As the page goes (a morph, a close): send these picks not yet written, in a way that outlives it (a keepalive
   *  request, a beacon, the main process). Without it they are lost with the page. The CLI's lock makes each write
   *  whole, but doesn't order two that are waiting for it: a flush and a write of the same key still in flight may land
   *  either way round (both carry picks made here; the flush has the newest). */
  flush?: (patch: Record<string, Value>) => void;
  watch?: (on: (raw: unknown) => void) => () => void;
};

/** Listen to a server's event stream: `on` gets each event's JSON (one that isn't JSON is skipped); returns stop. */
export type Listen = (on: (event: any) => void) => () => void;

const streams = new Map<string, { source: EventSource; handlers: Set<(e: any) => void>; unwatch: () => void }>();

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

/** The page heard the server at `url` say who it is: a ServerHello's `id`, or the same said another way (a Simplicial
 *  station's hello, an answer's SERVER_HEADER). The first id is the page's own server; true while it is that one. Another
 *  id is another server on its port (simplicial#395, articula): false, then and from then on, and those watching are
 *  told once (`ServerGone` says so). A stream or socket of the app's own calls it with each hello it hears. */
export function heardServer(url: string, id: string): boolean {
  const s = serverAt(url);
  if (s.replaced) return false;
  if (s.id === undefined || s.id === id) return (void (s.id = id), true);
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
 *  heard from that server (SERVER_HEADER, which another server refuses) and hears the one its answer carries
 *  (heardServer). Once another server answered, it asks nothing more and throws, as it does with that answer. A server
 *  that says no id (an older one) is never taken for another. */
export async function serverFetch(input: string, init: RequestInit = {}, url = "/"): Promise<Response> {
  const s = serverAt(url);
  if (s.replaced) throw new Error("another server answers here now");
  const headers = new Headers(init.headers);
  if (s.id !== undefined) headers.set(SERVER_HEADER, s.id);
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
 *  that said who it is, at an address the page can fetch (a path or http). */
function askIfStopped(url: string) {
  const s = serverAt(url);
  if (s.id === undefined || s.replaced || asking.has(url) || !/^(\/|https?:)/.test(url)) return;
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

/** What answers at an event stream's `url` now: nothing (a refused connection: its server stopped), an event stream,
 *  or something else. The connection is let go as soon as it answers. */
async function answerAt(url: string): Promise<"nothing" | "stream" | "other"> {
  const ctl = new AbortController();
  try {
    const r = await fetch(url, { cache: "no-store", headers: { accept: "text/event-stream" }, signal: ctl.signal });
    return r.ok && (r.headers.get("content-type") ?? "").startsWith("text/event-stream") ? "stream" : "other";
  } catch {
    return "nothing";
  } finally {
    ctl.abort();
  }
}

/** How many times in a row a stream that ended for good is opened again while an event stream answers there, before
 *  the page takes it for another's. */
const REOPENS = 3;

/** How long a broken stream's address is asked what answers there, and how often, before the page decides its server
 *  stopped (nothing answers) or was replaced (something else does): a refusal of half a second, or two answers in a row
 *  that aren't an event stream (a 502 from a busy machine), are a blip of the same server (QA of Malachite 0.3.0, N3b);
 *  a server that stopped is still said within the second (N2). */
const ASK_MS = 1000,
  ASK_EVERY_MS = 200;

/** A server's Server-Sent Events at `url` (Julix's and Malachite's `/events`): one EventSource for the page however
 *  many listen (a browser allows six connections to a host), closed when the last one stops; it reconnects by
 *  itself, to the same server only: another's hello (ServerHello) closes it for good. Once its server said who it was,
 *  a stream that breaks asks what answers there, again for a second while it isn't an event stream (ASK_MS): nothing is
 *  a server that stopped (serverStopped, QA of Malachite 0.3.0 N2: the window says so then, not when another server
 *  comes); a stream that ended for good though an event stream
 *  answers is opened again, its hello saying whose it is (one failed reconnect isn't another server, N3); anything else
 *  is not that server either. Each message is JSON; one that isn't is not ours and is skipped. */
export function eventStream(url = "/events"): Listen {
  return (on) => {
    const server = serverAt(url);
    let s = streams.get(url);
    if (!s && !server.replaced) {
      const handlers = new Set<(e: any) => void>();
      const mine: { source: EventSource; handlers: Set<(e: any) => void>; unwatch: () => void } = {
        source: null!,
        handlers,
        unwatch: () => {},
      };
      let asking = false,
        reopened = 0;
      const open = () => {
        const source = new EventSource(url);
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

async function json(method: string, url: string, server: string, body?: unknown): Promise<unknown> {
  const r = await serverFetch(
    url,
    {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    },
    server,
  );
  const j = await r.json().catch(() => ({ error: r.statusText }));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? r.statusText);
  return j;
}

/** settings.json through an app's own server (Julix, Malachite): GET and PUT `url` (through serverFetch, `server` the
 *  name the page knows its server by: its event stream's URL), a keepalive PUT as the page goes, and the file as the server pushes it on its event stream (`{type: "settings", settings}`) when `listen` is
 *  given. `legacy` and `legacyName` are the app's old TOML, moved once (SettingsIO). Pass the page's one `listen`
 *  (the app's own events use it too): a second `eventStream` would be the same stream, but an app's own EventSource
 *  beside it would open a second connection to the server. */
export function httpSettingsIO({
  url = "/api/settings",
  server = "/events",
  listen,
  legacy,
  legacyName,
}: { url?: string; server?: string; listen?: Listen } & Pick<SettingsIO, "legacy" | "legacyName"> = {}): SettingsIO {
  return {
    get: () => json("GET", url, server),
    put: (patch) => json("PUT", url, server, patch),
    // the page going (a morph, a close): what is picked and not yet written, in a request that outlives the page; to
    // the page's own server only (serverFetch): once another took its place, nothing is sent
    flush: (patch) =>
      void serverFetch(
        url,
        {
          method: "PUT",
          keepalive: true,
          headers: { "content-type": "application/json" },
          body: JSON.stringify(patch),
        },
        server,
      ).catch(() => {}),
    ...(listen
      ? {
          watch: (on: (raw: unknown) => void) =>
            listen((e) => {
              if (e?.type === "settings") on(e.settings);
            }),
        }
      : {}),
    ...(legacy ? { legacy } : {}),
    ...(legacyName ? { legacyName } : {}),
  };
}

/** Loaded settings: the newest copy so far, and every newer one as it comes. */
/** Loaded settings: the newest copy so far, every newer one as it comes, and `offer` for a copy this page got itself
 *  (a write's answer: the file as written). */
export type LoadedSettings = {
  first: SharedSettings;
  follow: (on: (s: SharedSettings) => void) => () => void;
  offer: (raw: unknown) => void;
};

/**
 * The settings before the first render (the first frame has the theme). It listens before it reads, so a change made
 * meanwhile isn't missed; of the answer and a pushed copy the newer (`rev`) wins. The one-time move of the old copies
 * runs only on a file it read, for keys it doesn't hold, and drops an old copy only once the file has taken it.
 */
export async function loadSettings(io: SettingsIO): Promise<LoadedSettings> {
  let latest: SharedSettings | null = null;
  const listeners = new Set<(s: SharedSettings) => void>();
  const take = (s: SharedSettings) => {
    if (latest && s.rev < latest.rev) return;
    latest = s;
    for (const l of listeners) l(s);
  };
  io.watch?.((raw) => take(parseSettings(raw))); // for the page's life
  let raw: unknown;
  try {
    raw = await io.get();
  } catch {
    raw = undefined;
  }
  if (raw !== undefined) {
    const { patch, found } = legacyPatch(raw, localValue);
    const file = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const moved = io.legacyName ? `moved.${io.legacyName}` : "";
    if (io.legacy && !(moved && file[moved] === true)) {
      try {
        for (const [k, v] of Object.entries(await io.legacy())) if (spec(k) && takes(spec(k)!, v)) patch[k] = v;
        if (moved) patch[moved] = true; // read: marked in the same write as what it held, never read again
      } catch (e) {
        // unreadable (a TOML the parser can't read, no server): nothing moved, nothing marked; next start again
        console.warn(
          `settings: ${io.legacyName ?? "the old settings"} not moved: ${e instanceof Error ? e.message : e}`,
        );
      }
    }
    let kept = true;
    if (Object.keys(patch).length) {
      // "$fill" (paperboat settings set): merged under the CLI's lock as fill-in only (keys the file hasn't, a table's
      // names it hasn't), so two apps moving at once both land and what is there, whoever put it, stays
      try {
        raw = await io.put({ ...patch, $fill: true });
      } catch {
        kept = false;
      }
      if (kept)
        for (const [k, v] of Object.entries(patch)) {
          const now = (raw as Record<string, unknown> | null)?.[k];
          if (typeof v !== "object" && now !== undefined && JSON.stringify(now) !== JSON.stringify(v))
            console.info(
              `settings: ${k} stays ${JSON.stringify(now)}; this app's old ${JSON.stringify(v)} isn't moved over it`,
            );
        }
    }
    if (kept)
      for (const k of found)
        try {
          localStorage.removeItem(k);
        } catch {
          /* storage blocked */
        }
    else raw = { ...(raw as object), ...patch }; // this visit uses them; the copies stay for the next try
  }
  take(parseSettings(raw));
  return {
    first: latest!,
    follow: (on) => {
      listeners.add(on);
      if (latest) on(latest);
      return () => listeners.delete(on);
    },
    offer: (raw) => {
      if (raw && typeof raw === "object") take(parseSettings(raw));
    },
  };
}

/** The settings, live: a change here is a patch to the file; a change anywhere else (another app, the Launcher,
 *  another window) comes in as it is pushed. Start from loadSettings' answer. */
export function useSettings(
  io: SettingsIO,
  loaded: LoadedSettings,
): [SharedSettings, (key: string, value: Value) => void] {
  const [settings, setSettings] = useState(loaded.first);
  const ioRef = useRef(io);
  ioRef.current = io;
  // what shows: the newest copy of the file (by rev) with the changes made here and not yet written laid over it, each
  // by its pick (a sequence number), so a key picked A, B, A shows A, a write that fails goes back to the file's value,
  // and a late answer never shows over a newer file. Writes go out one at a time, in the order picked.
  const last = useRef(loaded.first);
  const pending = useRef(new Map<string, { value: Value; n: number }>());
  const sending = useRef(new Set<string>());
  const seq = useRef(0);
  const show = useCallback(
    () => setSettings({ ...last.current, ...Object.fromEntries([...pending.current].map(([k, p]) => [k, p.value])) }),
    [],
  );
  useEffect(
    () =>
      loaded.follow((s) => {
        last.current = s;
        show();
      }),
    [loaded, show],
  );
  // one write in flight per key (a key's picks reach the file in the order picked; keys never wait on each other),
  // the newest pick sent when it settles; a write that never answers fails after its timeout
  const send = useCallback(
    (key: string) => {
      const p = pending.current.get(key);
      if (!p) return;
      sending.current.add(key);
      const io = ioRef.current;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise((_, no) => {
        timer = setTimeout(() => no(new Error("no answer")), io.timeoutMs ?? 15_000);
      });
      const settle = (raw?: unknown) => {
        clearTimeout(timer);
        sending.current.delete(key);
        if (raw !== undefined) loaded.offer(raw);
        if (pending.current.get(key)?.n === p.n) pending.current.delete(key);
        else if (pending.current.has(key)) send(key); // picked again meanwhile: that pick next
        show();
      };
      void Promise.race([io.put({ [key]: p.value }), late]).then(settle, () => settle());
    },
    [loaded, show],
  );
  const set = useCallback(
    (key: string, value: Value) => {
      const patch = settingPatch(key, value);
      if (!Object.keys(patch).length) return;
      pending.current.set(key, { value: patch[key], n: ++seq.current });
      show();
      if (!sending.current.has(key)) send(key);
    },
    [send, show],
  );
  // the page going: what is picked and not yet in the file goes out in a way that outlives it
  useEffect(() => {
    const go = () => {
      if (!pending.current.size) return;
      ioRef.current.flush?.(Object.fromEntries([...pending.current].map(([k, p]) => [k, p.value])));
    };
    if (typeof window === "undefined") return;
    window.addEventListener("pagehide", go);
    return () => window.removeEventListener("pagehide", go);
  }, []);
  return [settings, set];
}
