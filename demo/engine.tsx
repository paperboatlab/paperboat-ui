// The container engine's toasts (`useEngineNotices`, paperboat docs/control.md "Events"), driven by a stand-in that sends
// the events as paperboatd does: `npm run demo`, then open demo/engine.html?state=<state>&theme=dark. States: starting,
// failed, missing, missing-terminal, making, made, not-made, native, pull-failed, emulated, native-only, all.
// `?state=missing` is live: its key makes the machine with a stand-in that sends machine.progress, then ends.
import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Toasts, useToasts, Notifications } from "../src/feedback/Toasts.tsx";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import { useEngineNotices } from "../src/runtimes/useEngineNotices.ts";
import type { EngineEvent } from "../src/runtimes/engineNotices.ts";
import type { Listen } from "../src/workspace/server.ts";

const q = new URLSearchParams(location.search);
const state = q.get("state") ?? "starting";
const machine = "podman-machine-default";
const POD = { engine: "podman", machine };

/** The stand-in for an app server's event stream: `send` says what paperboatd would. */
function standIn() {
  const on = new Set<(m: unknown) => void>();
  const listen: Listen = (f) => (on.add(f), () => on.delete(f));
  const send = (e: EngineEvent) => on.forEach((f) => f({ type: "runtime", event: e }));
  return { listen, send };
}

const SCRIPT: Record<string, EngineEvent[]> = {
  starting: [{ event: "engine.starting", ...POD }],
  failed: [
    { event: "engine.starting", ...POD },
    {
      event: "engine.start_failed",
      ...POD,
      error: "Error: failed to start the machine: not enough memory (needs 2 GiB)",
    },
  ],
  missing: [
    {
      event: "engine.machine_missing",
      engine: "podman",
      download: "936 MB",
      disk: "11 GB",
      command: "paperboat runtime machine init",
    },
  ],
  "missing-terminal": [
    {
      event: "engine.machine_missing",
      engine: "podman",
      download: "936 MB",
      disk: "11 GB",
      command: "paperboat runtime machine init",
    },
  ],
  native: [
    {
      event: "runtime.started",
      runtime: "julia@1.11.9",
      owner: "malachite:notes",
      why_native:
        "podman's machine podman-machine-default didn't start: not enough memory; docker isn't running: open Docker Desktop",
    },
  ],
  "pull-failed": [
    { event: "runtime.pull_failed", runtime: "julia@1.11.9", error: "dial tcp: lookup ghcr.io: no such host" },
  ],
  emulated: [
    {
      event: "runtime.emulated",
      runtime: "omc@1.27.1",
      emulated: "amd64 on arm64",
      message: "OpenModelica runs emulated",
    },
  ],
  "native-only": [
    {
      event: "packages.native_only",
      runtime: "python@3.13",
      project: "/Users/me/notes",
      packages: ["numpy"],
      message: "numpy was added for sessions natively, not for containers: run paperboat package add python numpy",
    },
  ],
};
SCRIPT.making = [];
SCRIPT["not-made"] = [];
SCRIPT.all = [...SCRIPT.starting, ...SCRIPT.native, ...SCRIPT["pull-failed"]];

function Demo() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  const notes = useToasts();
  const sim = useMemo(standIn, []);
  const latest = useRef(notes.toasts);
  latest.current = notes.toasts;
  (window as unknown as { __send: typeof sim.send }).__send = sim.send;
  useEngineNotices(sim.listen, {
    show: notes.show,
    dismiss: notes.dismiss,
    app: "malachite",
    mac: true,
    progressMs: 100,
    makeMachine:
      state === "not-made"
        ? () => Promise.reject(new Error("Error: pulling the machine image: unexpected EOF (the connection was reset)"))
        : state === "missing" || state === "making"
          ? async () => {
              for (const line of [
                "Looking up the machine image…",
                "Copying blob 3 of 9 (312 MB of 936 MB)",
                "Extracting the disk image",
              ]) {
                sim.send({ event: "machine.progress", stream: "stderr", line });
                await new Promise((r) => setTimeout(r, q.has("hold") ? 3_600_000 : 600));
              }
              sim.send({ event: "engine.machine_made", engine: "podman", machine });
            }
          : undefined,
  });
  useEffect(() => {
    if (state === "made") {
      sim.send({ event: "engine.machine_made", engine: "podman", machine });
      return;
    }
    for (const e of SCRIPT[state] ?? []) sim.send(e);
    // ?state=making: the offer, and its key pressed once it shows (hold: the stand-in's progress never ends)
    if (state === "making" || state === "not-made") {
      sim.send({ event: "engine.machine_missing", engine: "podman", download: "936 MB", disk: "11 GB" });
      setTimeout(() => {
        // the key, as a press does: its action runs, then the toast is dismissed
        const offer = latest.current.find((t) => t.actions?.length);
        offer?.actions?.[0].run();
        if (offer) notes.dismiss(offer.id);
      }, 100);
    }
  }, []);
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "var(--size-sm)/1.45 var(--font-sans)",
      }}
    >
      <header style={{ display: "flex", justifyContent: "flex-end", padding: 12 }}>
        <Notifications {...notes} />
      </header>
      <p style={{ padding: "0 16px", color: "var(--text-dim)" }}>
        Stand-in for paperboatd's events (<code>?state={state}</code>): the toasts are the kit's own.
      </p>
      <Toasts toasts={notes.toasts} onDismiss={notes.dismiss} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
