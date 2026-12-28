// $PAPERBOAT_HOME/settings.json in a page (paperboat-ui#124): read through the schema in settingsSchema.ts (a value it
// doesn't take falls back to its default), written as a patch of the keys that changed (last writer wins per key),
// through the app's server (httpSettingsIO) or the host's own, and kept live in useSettings. A guest's of a shared hub
// stay in their own browser (browserSettingsIO).
// The app's server, which reads and writes the file for the page, is reached through server.ts.
import { useCallback, useEffect, useRef, useState } from "react";
import { SETTINGS, type SettingSpec, type SharedSettings, type Value } from "../settings/settingsSchema.ts";
import { readStored, writeStored } from "../settings/storage.ts";
import { type Listen, serverFetch } from "./server.ts";
import { kitToast } from "../feedback/catalogue.ts";
import { tellWindow } from "../feedback/kitNews.ts";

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

// A write that failed is said in the window's toasts, so no app has to (paperboat-ui#457, #454).
// Their ids are below zero, where no other toast's is: one toast for however many keys failed, and one of its own
// for each file put aside, so the bell keeps every path.
const NOT_SAVED = -1;
let damaged = NOT_SAVED;
/** Why a write failed, in the words of what failed: without Electron's wrapping of a main process's error, and a
 *  fetch that reached no server in our own. */
const whyNot = (e: unknown) =>
  e instanceof TypeError
    ? "the app's server doesn't answer"
    : String((e as { message?: unknown } | null)?.message ?? e).replace(
        /^Error invoking remote method '[^']*': (\w*Error: )?/,
        "",
      );
/** Where a damaged settings.json went: `paperboat settings set` moves it aside instead of writing, and says so. */
const movedAside = (why: string) => /isn't JSON: kept as (.+\.bad-\d+),/.exec(why)?.[1];
const sayDamaged = (file: string) => tellWindow({ ...kitToast("kit.msg.settings-kept", { file }), id: --damaged });
function sayNotSaved(e: unknown) {
  const why = whyNot(e),
    file = movedAside(why);
  if (file) sayDamaged(file);
  else tellWindow({ ...kitToast("kit.msg.setting-not-saved", { error: why }), id: NOT_SAVED });
}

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

const isTable = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const revOf = (v: Record<string, unknown>) => Number(v.rev) || 0;

/** Where a browser keeps what its person picks on a shared hub's pages. The hub's page and its apps have one address,
 *  so one place: a theme picked in one of them holds in all. */
const KEPT = "paperboat.settings";

/** The settings of a shared hub's pages: what a person picks (the theme, the sizes, the editor) stays in their own
 *  browser, and the host's settings.json is neither read nor written. A write answers all that is kept, never its
 *  patch alone: a key the answer lacks would go back to its default (paperboat-ui#664). Make one for the page's life. */
export function browserSettingsIO(): SettingsIO {
  // in memory too: with storage blocked or full, the picks last as long as the page
  let kept: Record<string, unknown> = {};
  /** The newest copy: another tab of this browser may have written since. */
  const newest = () => {
    const stored = readStored(KEPT, isTable);
    if (stored && revOf(stored) >= revOf(kept)) kept = stored;
    return kept;
  };
  return {
    get: async () => newest(),
    // `$fill` (loadSettings' move of this browser's older copies): only what isn't kept yet
    put: async ({ $fill, ...patch }) => {
      const was = newest();
      kept = { ...was, ...patch, ...($fill ? was : {}), rev: revOf(was) + 1 };
      writeStored(KEPT, kept);
      return kept;
    },
    watch: (on) => {
      const heard = (e: StorageEvent) => {
        if (e.key === KEPT) on(newest());
      };
      window.addEventListener("storage", heard);
      return () => window.removeEventListener("storage", heard);
    },
  };
}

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
      } catch (e) {
        kept = false;
        // nothing was changed by hand, so only a damaged file put aside is said here; the move is tried next start
        const file = movedAside(whyNot(e));
        if (file) sayDamaged(file);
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
      const ms = io.timeoutMs ?? 15_000;
      const late = new Promise((_, no) => {
        timer = setTimeout(() => no(new Error(`no answer in ${ms / 1000} s`)), ms);
      });
      const settle = (raw?: unknown) => {
        clearTimeout(timer);
        sending.current.delete(key);
        if (raw !== undefined) loaded.offer(raw);
        if (pending.current.get(key)?.n === p.n) pending.current.delete(key);
        else if (pending.current.has(key)) send(key); // picked again meanwhile: that pick next
        show();
      };
      void Promise.race([io.put({ [key]: p.value }), late]).then(settle, (e) => {
        settle();
        sayNotSaved(e);
      });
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
