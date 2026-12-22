// The container engine's messages, the same in every app (paperboat docs/control.md: `engine.starting`,
// `engine.start_failed`, `engine.machine_missing`, `machine.progress`, `runtime.pull_failed`, `runtime.started`'s
// `why_native`, `runtime.emulated`, `packages.native_only`). They are KIT_MESSAGES' last entries (catalogue.ts), so an
// app's Messages page and its docs export carry them; runtimes/engineNotices.ts says when each shows.
import type { MessageSpec } from "./catalogue.ts";

export const ENGINE_MESSAGES = [
  {
    id: "kit.msg.engine-starting",
    level: "info",
    from: "page",
    title: "Starting {engine}",
    detail: "Its virtual machine takes a few seconds. What you started waits for it.",
    params: { engine: "the container engine (Podman)" },
    meaning:
      "The first thing that needs a container found the engine's virtual machine stopped, and Paperboat is starting it. It shows with the working mark and goes when the machine is up.",
    fix: "Nothing to do; wait for it. Paperboat stops the machine again when nothing needs it, only if it started it.",
  },
  {
    id: "kit.msg.engine-started",
    level: "done",
    from: "page",
    title: "{engine} started",
    params: { engine: "the container engine (Podman)" },
    meaning: "The engine's virtual machine is up. Its toast goes away at once; this entry stays in the notifications.",
    fix: "Nothing to do.",
  },
  {
    id: "kit.msg.engine-start-failed",
    level: "error",
    from: "page",
    title: "{engine} didn't start",
    detail: "{error} · Run {command} in a terminal to see why, then try again",
    params: {
      engine: "the container engine (Podman)",
      error: "why, in the engine's own words",
      command: "the command that starts the machine by hand (podman machine start default)",
    },
    meaning:
      "The engine's virtual machine would not start, so what you started could not run in a container. The words under the title are the engine's own.",
    fix: "Run the command in a terminal: it prints the engine's full message. Free what it names (disk space, memory), or open Docker Desktop, which Paperboat uses when Podman can't run. Then start again.",
  },
  {
    id: "kit.msg.machine-missing",
    level: "warning",
    from: "page",
    title: "{engine} needs its virtual machine (a {download} download)",
    detail: "It takes {disk} of disk, and it is made only when you choose Make the machine.",
    params: {
      engine: "the container engine (Podman)",
      download: "the download's size (936 MB)",
      disk: "the disk the machine takes (11 GB)",
    },
    meaning:
      "On a Mac the engine runs containers in a virtual machine, and there is none yet. Nothing is downloaded until you choose to.",
    fix: "Choose Make the machine on the toast, or run paperboat runtime machine init in a terminal. It is made once; after that it starts by itself when something needs it.",
  },
  {
    id: "kit.msg.machine-missing-terminal",
    level: "warning",
    from: "page",
    title: "{engine} needs its virtual machine (a {download} download)",
    detail: "It takes {disk} of disk. Run {command} in a terminal to make it.",
    params: {
      engine: "the container engine (Podman)",
      download: "the download's size (936 MB)",
      disk: "the disk the machine takes (11 GB)",
      command: "the command that makes it (paperboat runtime machine init)",
    },
    meaning:
      "The same as Make the machine, for an app that can't make it from its window: the machine is made only by the command.",
    fix: "Run the command in a terminal. It is made once.",
  },
  {
    id: "kit.msg.machine-making",
    level: "info",
    from: "page",
    title: "Making {engine}'s virtual machine",
    detail: "{line}",
    params: { engine: "the container engine (Podman)", line: "the engine's latest line of progress" },
    meaning: "The machine is being downloaded and made: the line under the title follows the engine's own progress.",
    fix: "Nothing to do; wait for it. It can take several minutes.",
  },
  {
    id: "kit.msg.machine-made",
    level: "done",
    from: "page",
    title: "{engine}'s virtual machine is made",
    detail: "It starts when something needs it.",
    params: { engine: "the container engine (Podman)" },
    meaning: "The machine exists. Nothing is running yet.",
    fix: "Nothing to do: start the cell or the station again.",
  },
  {
    id: "kit.msg.machine-not-made",
    level: "error",
    from: "page",
    title: "Couldn't make {engine}'s virtual machine",
    detail: "{error}",
    params: { engine: "the container engine (Podman)", error: "why, in the engine's own words" },
    meaning: "The machine was not made; nothing was left half done that Paperboat knows of.",
    fix: "Read the reason (the network, the disk). Then choose Make the machine again, or run paperboat runtime machine init.",
  },
  {
    id: "kit.msg.pull-failed",
    level: "error",
    from: "page",
    title: "Couldn't download the {runtime} runtime",
    detail: "{error} · Check the network, then try again",
    params: {
      runtime: "the runtime and its version (Julia 1.11.9)",
      error: "why: that the download server can't be reached, else the end of the engine's last line",
    },
    meaning:
      "The runtime's image didn't come down. It is never run on this computer's own program instead behind your back.",
    fix: "Check the network connection, then start it again; the download goes on from what came.",
  },
  {
    id: "kit.msg.runs-natively",
    level: "info",
    from: "page",
    title: "{runtime} runs on this computer, not in a container",
    detail: "{why}",
    params: {
      runtime: "the runtime and its version (Julia 1.11.9)",
      why: "why no engine could run it, as Paperboat says",
    },
    meaning:
      "A container engine comes first, but none could run this, so this computer's own program does, without the container's isolation. It is said on a Mac only (on Linux, no engine is normal), once for each reason, as the app starts.",
    fix: "Read the reason: it says what to start or install (Podman, or Docker Desktop). Then start it again.",
  },
  {
    id: "kit.msg.runs-emulated",
    level: "warning",
    from: "page",
    title: "{runtime} runs emulated",
    detail: "{emulated}: slower than on its own CPU",
    params: {
      runtime: "the runtime and its version (Julia 1.11.9)",
      emulated: "the image's CPU on this one (amd64 on arm64)",
    },
    meaning:
      "The runtime's image is built for another CPU than this computer's, so the engine translates it. It works, more slowly.",
    fix: "Nothing to do. It shows once for each runtime.",
  },
  {
    id: "kit.msg.packages-native-only",
    level: "warning",
    from: "page",
    title: "Some packages aren't in the container",
    detail: "{message}",
    params: { message: "which packages, and what to run, in Paperboat's words" },
    meaning:
      "Packages added to this computer's own Julia or Python are not in the runtime's container, so a session in the container does not have them.",
    fix: "Run what the message names to add them for containers too.",
  },
] as const satisfies readonly MessageSpec[];
