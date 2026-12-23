// The runtimes key's words (RuntimesKey.tsx; ui-example "Runtimes key"): a row's logo and line, the key's
// badge and name. Pure, so the apps show a session the same way whatever their daemon calls it.
import { formatBytes } from "../values/format.ts";
import type { IconName } from "../icons/iconSet.ts";

/** Not started, starting, up and idle, running something, failed. */
export type RuntimeState = "off" | "starting" | "idle" | "busy" | "failed";

/** One runtime or session in the peek. Times in seconds, memory in bytes, cpu in percent. */
export type Runtime = {
  id: string;
  /** What the row says in bold: "Julia 1.11.6". */
  name: string;
  /** Its language ("julia", "python", "openmodelica"; a pin like "julia@1.11.9" too): the logo. */
  lang: string;
  state: RuntimeState;
  /** How it runs: "podman", a mode. */
  via?: string;
  /** What a row that is up is, when it is not a session: "station", "command". */
  kind?: string;
  up?: number;
  idle?: number;
  memory?: number;
  cpu?: number;
  /** What runs now (busy, starting): "cell [4] in step-response". */
  now?: string;
  /** A line under it: what uses it, what needs it, why it failed. */
  note?: string;
  /** The row's keys, each shown when given and the state allows it. */
  onInterrupt?: () => void;
  onRestart?: () => void;
  onStop?: () => void;
  onStart?: () => void;
};

/** A session as paperboatd's runtimes peek sends it (paperboat docs/runtime.md, `GET /runtimes`), the fields every
 *  app shows; each app's own (what it runs, its runtime's name) ride beside them. Times in seconds. */
export type RuntimeSession = {
  id: string;
  backend: string;
  state?: string;
  uptime_s?: number;
  idle_s?: number;
  stats?: { cpu_percent?: number; memory_bytes?: number } | null;
};

/** A paperboatd session as the key's row: its id, how it runs, its times and memory from the session; its name,
 *  language, what it runs now and its keys from the app (`busy`: it runs something). `row.id` replaces the session's. */
export function sessionRuntime(
  s: RuntimeSession,
  { busy, ...row }: Omit<Runtime, "state" | "id"> & { id?: string; busy: boolean },
): Runtime {
  return {
    id: s.id,
    state: busy ? "busy" : "idle",
    via: s.backend,
    up: s.uptime_s,
    idle: s.idle_s,
    memory: s.stats?.memory_bytes ?? undefined,
    ...row,
  };
}

export const STATE_WORDS: Record<RuntimeState, string> = {
  off: "not started",
  starting: "starting",
  idle: "idle",
  busy: "running",
  failed: "failed",
};

const LOGOS: Record<string, string> = { julia: "jl", python: "py", openmodelica: "mo", modelica: "mo", omc: "mo" };
const ICONS: Record<string, IconName> = { jl: "lang-julia", py: "lang-python", mo: "lang-modelica" };

/** The two letters in a row's square: "julia@1.11.9" is jl. */
export function runtimeLogo(lang: string) {
  const l = lang.split("@")[0].trim().toLowerCase();
  return LOGOS[l] ?? l.slice(0, 2);
}

/** The language's icon (icons.toml lang-*), or undefined for a language without one: then its letters. */
export const runtimeIcon = (lang: string): IconName | undefined => ICONS[runtimeLogo(lang)];

export const duration = (s: number) =>
  s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;

/** The mono line under a row's name: "session · podman · up 42 min · 1.2 GB". */
export function runtimeLine(r: Runtime) {
  if (r.state === "off") return "not started · starts on first use";
  const time =
    r.state === "idle" && r.idle !== undefined
      ? `idle ${duration(r.idle)}`
      : r.up !== undefined && r.state !== "failed"
        ? `up ${duration(r.up)}`
        : "";
  const head = r.state === "idle" || r.state === "busy" ? (r.kind ?? "session") : STATE_WORDS[r.state];
  return [
    head,
    r.via,
    time,
    r.memory ? formatBytes(r.memory) : "",
    r.cpu !== undefined && r.state !== "failed" ? `${Math.round(r.cpu)} % cpu` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export type RuntimesSummary = { count: number; live: boolean; failed: boolean };

/** The key: its badge counts the sessions up (! when one failed); its border runs while one works. */
export function runtimesSummary(rs: readonly Runtime[]): RuntimesSummary {
  const has = (...s: RuntimeState[]) => rs.filter((r) => s.includes(r.state)).length;
  return { count: has("idle", "busy", "starting"), live: has("busy", "starting") > 0, failed: has("failed") > 0 };
}

/** The key's name for a screen reader and its tooltip: "Runtimes: 2 sessions, running". */
export function runtimesLabel({ count, live, failed }: RuntimesSummary, name = "Runtimes") {
  const parts = [
    count && `${count} session${count === 1 ? "" : "s"}`,
    live && "running",
    failed && "one failed",
  ].filter(Boolean);
  return parts.length ? `${name}: ${parts.join(", ")}` : name;
}
