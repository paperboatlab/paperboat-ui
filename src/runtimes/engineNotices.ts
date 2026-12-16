// What every app says of the container engine (paperboat docs/control.md, "Events"), once: the toasts for
// `engine.starting`, `engine.started`, `engine.start_failed`, `engine.machine_missing` (with the key that makes the
// machine), `machine.progress`, `engine.machine_made`, `runtime.pull_failed`, `runtime.emulated`,
// `packages.native_only`, and the reason of a lease that runs natively (`why_native`, on `runtime.started`). No React:
// `createEngineNotices` takes the toasts' `show` and `dismiss`, so `useEngineNotices.ts` is a hook over it and a test
// drives it with a list. The words are the kit's messages (feedback/engineMessages.ts); the news builders (`engineNews`)
// are what the Launcher's Runtimes page draws too, so the two never differ.
import { onMac } from "../commands/keys.ts";
import { kitToast, type KitMessageId, type MessageParams } from "../feedback/catalogue.ts";
import type { NoteAction, ToastNews, ToastState } from "../feedback/toastModel.ts";

/** A paperboatd event, as `runtime events --json` gives it and an app's server sends it on (`{type:"runtime", event}`). */
export type EngineEvent = { event: string; [key: string]: unknown };

/** An app server's event as paperboatd's: the servers send paperboatd's events on as `{type: "runtime", event}`. */
export function engineEventOf(msg: unknown): EngineEvent | undefined {
  const m = msg as { type?: unknown; event?: unknown } | null;
  const e = m?.type === "runtime" ? (m.event as { event?: unknown } | null) : undefined;
  return e && typeof e.event === "string" ? (e as EngineEvent) : undefined;
}

const ENGINES: Record<string, string> = { podman: "Podman", docker: "Docker", colima: "Colima" };
// the runtimes' ids as paperboat names them (runtimes/<name>/runtime.toml): OpenModelica's is omc
const RUNTIMES: Record<string, string> = {
  julia: "Julia",
  python: "Python",
  omc: "OpenModelica",
  openmodelica: "OpenModelica",
};

/** An engine as the words call it: "Podman". */
export const engineName = (engine: unknown): string => {
  const e = String(engine ?? "").trim();
  return ENGINES[e.toLowerCase()] ?? (e ? e[0].toUpperCase() + e.slice(1) : "The container engine");
};

/** A runtime's id as the words call it: "julia@1.11.9" is "Julia 1.11.9". */
export function runtimeTitle(id: unknown): string {
  const [name, version] = String(id ?? "").split("@");
  const n = RUNTIMES[name.toLowerCase()] ?? (name ? name[0].toUpperCase() + name.slice(1) : "The runtime");
  return version ? `${n} ${version}` : n;
}

/** Why a download failed, in plain words: that the server can't be reached, else the end of the engine's last line
 *  (its cause, past the image's long name). */
export function pullWhy(error: string): string {
  const line = error.trim().split("\n").pop()?.trim() || "no reason given";
  if (NO_NETWORK.test(line)) return "The download server can't be reached";
  const parts = line.replace(/^Error( response from daemon)?: /, "").split(": ");
  return parts.length > 2 && line.length > 90 ? parts.slice(-2).join(": ") : parts.join(": ");
}
const NO_NETWORK =
  /no such host|dial (tcp|udp)|network is unreachable|no route to host|connection (refused|reset)|i\/o timeout|TLS handshake|name resolution|could not resolve|proxyconnect/i;

const str = (e: EngineEvent, k: string, fallback = "") =>
  typeof e[k] === "string" && e[k] ? (e[k] as string) : fallback;
const news = (id: KitMessageId, params: MessageParams, state?: ToastState): ToastNews => ({
  ...kitToast(id, params),
  ...(state ? { state } : {}),
});

/** The toasts' news for each state of the engine, from its event's own fields; the Launcher draws the same. */
export const engineNews = {
  /** "Starting Podman", working: it goes when `engine.started` comes. */
  starting: (e: EngineEvent) => news("kit.msg.engine-starting", { engine: engineName(e.engine) }, "working"),
  started: (e: EngineEvent) => news("kit.msg.engine-started", { engine: engineName(e.engine) }),
  /** Why, in the engine's own words, and what to do: the command that shows the engine's full message. */
  startFailed: (e: EngineEvent) =>
    news("kit.msg.engine-start-failed", {
      engine: engineName(e.engine),
      error: str(e, "error", "no reason given"),
      command: `${str(e, "engine", "podman")} machine start ${str(e, "machine")}`.trim(),
    }),
  /** No machine yet. With `make` a key makes it (never made without it); without, the words give the command. */
  missing(e: EngineEvent, make?: () => void): ToastNews {
    const p = {
      engine: engineName(e.engine),
      download: str(e, "download", "936 MB"),
      disk: str(e, "disk", "11 GB"),
      command: str(e, "command", "paperboat runtime machine init"),
    };
    const actions: NoteAction[] | undefined = make
      ? [{ label: "Make the machine", run: make, primary: true }]
      : undefined;
    return {
      ...kitToast(make ? "kit.msg.machine-missing" : "kit.msg.machine-missing-terminal", p),
      ...(actions ? { actions } : {}),
    };
  },
  /** The machine being made: `line` is the engine's latest line. */
  making: (engine: unknown, line = "Starting…") =>
    news("kit.msg.machine-making", { engine: engineName(engine), line }, "working"),
  made: (engine: unknown) => news("kit.msg.machine-made", { engine: engineName(engine) }),
  notMade: (engine: unknown, error: unknown) =>
    news("kit.msg.machine-not-made", {
      engine: engineName(engine),
      error: error && typeof error === "object" && "message" in error ? String(error.message) : String(error ?? ""),
    }),
  pullFailed: (e: EngineEvent) =>
    news("kit.msg.pull-failed", { runtime: runtimeTitle(e.runtime), error: pullWhy(str(e, "error")) }),
  /** A lease that runs natively although an engine came first: why that engine couldn't. */
  natively: (runtime: unknown, why: string) => news("kit.msg.runs-natively", { runtime: runtimeTitle(runtime), why }),
  emulated: (e: EngineEvent) =>
    news("kit.msg.runs-emulated", { runtime: runtimeTitle(e.runtime), emulated: str(e, "emulated", "another CPU") }),
  nativeOnly: (e: EngineEvent) => news("kit.msg.packages-native-only", { message: str(e, "message") }),
};

/** One toast's place: a number of its own, so the same news shown again replaces it and nothing else shares it. */
const ID = { starting: -7101, missing: -7102, machine: -7103 };
const idOf = (kind: string, key: string) => {
  let h = 7;
  for (const c of `${kind} ${key}`) h = (h * 31 + c.charCodeAt(0)) % 1_000_000;
  return -8_000_000 - h;
};

export type EngineNoticeOptions = {
  show: (toast: ToastNews & { id: number }) => void;
  dismiss: (id: number) => void;
  /** The app's name, as its leases' owner starts (`malachite:<hub>`): a lease that runs natively is said only for the
   *  app's own, since every app hears every lease's `runtime.started`. Without it, every lease's is. */
  app?: string;
  /** Makes the engine's machine (paperboatd's `machine.init`; its `machine.progress` events come to `handle`). Without
   *  it, the toast for a missing machine gives the command to run in a terminal and has no key. */
  makeMachine?: () => Promise<unknown>;
  /** Whether this is a Mac, where a lease that runs natively is said (`why_native`): on Linux running without Podman is
   *  normal and a toast at each app start would nag. The page's own platform by default. */
  mac?: boolean;
  /** Progress lines show at most this often (ms): the engine prints many a second. 250 by default. */
  progressMs?: number;
  /** A failed download's Retry key: what starts it again, given the runtime ("julia@1.11.9"), or nothing for one that
   *  isn't the app's (every app hears every download). */
  retry?: (runtime: string) => (() => unknown) | undefined;
};

/** What has been told, once per app start: a page keeps one `told` for as long as it lives. */
export type Told = Set<string>;
const pageTold: Told = new Set();
/** Forgets what the page was told (a test, or an app that starts again without reloading its page). */
export const resetEngineNotices = () => pageTold.clear();

export type EngineNotices = {
  /** An event from paperboatd; one that isn't the engine's is ignored. */
  handle(e: EngineEvent): void;
  /** Whether a toast here already says this failure of a start (paperboatd's words for it, "pull of … failed: …"): the
   *  app leaves its own out, so one failure is one toast (paperboat-ui#444). */
  said(error: string): boolean;
};

/** The engine's events as toasts. Each is said once: a machine that is missing until it is made, a lease's reason
 *  (`why_native`) once per runtime and reason as the app starts (never at every cell), an emulated runtime once, the
 *  packages that are native only once. Starting and failing share one toast, and the machine's making is one toast
 *  from the key to its end. The machine is made only by the key (`makeMachine`), never by an event. */
export function createEngineNotices(o: EngineNoticeOptions, told: Told = pageTold): EngineNotices {
  let making: { engine: unknown; line: string; timer?: ReturnType<typeof setTimeout> } | undefined;
  // the downloads that failed and haven't begun again, by runtime: the engine's words for each
  const failed = new Map<string, string>();
  const once = (key: string) => (told.has(key) ? false : (told.add(key), true));
  const progress = () => {
    if (!making) return;
    making.timer = undefined;
    o.show({ ...engineNews.making(making.engine, making.line), id: ID.machine });
  };
  const end = () => {
    const m = making;
    if (m?.timer) clearTimeout(m.timer);
    making = undefined;
    // made, or not: the offer comes again with the next lease that finds no machine
    told.delete("missing");
    return m;
  };
  const make = (e: EngineEvent) => () => {
    if (making || !o.makeMachine) return;
    making = { engine: e.engine, line: "Starting…" };
    progress();
    o.makeMachine().then(
      () => o.show({ ...engineNews.made(end()?.engine ?? e.engine), id: ID.machine }),
      (err) => o.show({ ...engineNews.notMade(end()?.engine ?? e.engine, err), id: ID.machine }),
    );
  };
  return {
    said: (error) =>
      /\bpull of \S+ failed:/.test(error) && [...failed.values()].some((why) => !!why && error.includes(why)),
    handle(e) {
      // its download begins again, ends, or it starts: the failure is over, and its toast goes
      if (e.event === "runtime.pulling" || e.event === "runtime.pulled" || e.event === "runtime.started") {
        const runtime = str(e, "runtime");
        if (failed.delete(runtime)) o.dismiss(idOf("pull", runtime));
      }
      switch (e.event) {
        case "engine.starting":
          o.show({ ...engineNews.starting(e), id: ID.starting });
          break;
        case "engine.started":
          // gone when it has started: its news in the history says so, the toast leaves at once
          o.show({ ...engineNews.started(e), id: ID.starting });
          o.dismiss(ID.starting);
          break;
        case "engine.start_failed":
          o.show({ ...engineNews.startFailed(e), id: ID.starting });
          break;
        case "engine.machine_missing":
          if (making || !once("missing")) break;
          o.show({ ...engineNews.missing(e, o.makeMachine ? make(e) : undefined), id: ID.missing });
          break;
        case "machine.progress": {
          const line = str(e, "line").trim();
          if (!making || !line) break;
          making.line = line;
          if (!making.timer) making.timer = setTimeout(progress, o.progressMs ?? 250);
          break;
        }
        case "engine.machine_made":
          // made by this app's key, by the Launcher or in a terminal: the machine is there, so the offer goes
          end();
          o.dismiss(ID.missing);
          o.show({ ...engineNews.made(e.engine), id: ID.machine });
          break;
        case "runtime.pull_failed": {
          const runtime = str(e, "runtime"),
            again = o.retry?.(runtime);
          failed.set(runtime, str(e, "error").trim());
          o.show({
            ...engineNews.pullFailed(e),
            ...(again ? { actions: [{ label: "Retry", primary: true, run: again }] } : {}),
            id: idOf("pull", runtime),
          });
          break;
        }
        case "runtime.emulated":
          if (once(`emulated ${str(e, "runtime")}`))
            o.show({ ...engineNews.emulated(e), id: idOf("emulated", str(e, "runtime")) });
          break;
        case "packages.native_only":
          if (once(`native-only ${str(e, "runtime")} ${str(e, "project")} ${str(e, "message")}`))
            o.show({ ...engineNews.nativeOnly(e), id: idOf("native-only", str(e, "runtime") + str(e, "project")) });
          break;
        case "runtime.started": {
          const why = str(e, "why_native");
          if (!why || !(o.mac ?? onMac())) break;
          const owner = str(e, "owner");
          if (o.app && owner !== o.app && !owner.startsWith(`${o.app}:`)) break;
          if (once(`native ${str(e, "runtime")} ${why}`))
            o.show({ ...engineNews.natively(e.runtime, why), id: idOf("native", str(e, "runtime")) });
          break;
        }
      }
    },
  };
}

/** A lease as `acquire` returns it, as the `runtime.started` event that says why it runs natively: for an app that reads
 *  the lease and not the event. */
export const leaseEvent = (lease: {
  runtime: string;
  owner?: string;
  why_native?: string;
  emulated?: string;
}): EngineEvent => ({
  event: "runtime.started",
  runtime: lease.runtime,
  owner: lease.owner ?? "",
  why_native: lease.why_native ?? "",
  emulated: lease.emulated ?? "",
});
