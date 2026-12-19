import type { ReactNode } from "react";
import { describe } from "../commands/keys.ts";
import { Key } from "../controls/Key.tsx";
// RunOptions and VarControls are passed or slotted if needed
/** Shared floating surface for a group of page controls. */
export function DockFrame({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className ? `dock ${className}` : "dock"} role="group" aria-label={label}>
      {children}
    </div>
  );
}

export type DockProps = {
  canRun: boolean;
  whyNot?: string;
  running: boolean;
  status?: string;
  statusText?: ReactNode;
  optionsSlot?: ReactNode;
  controlsSlot?: ReactNode;
  onRun: () => void;
  onCancel: () => void;
};

const runTip = () => `Run (${describe("Ctrl R")})`;

/**
 * The run dock (#78): Run (the one tinted key), Cancel, the next run's length and speed, and where the run is.
 * It floats at the bottom of the pages, raised over live content, so the top bar can be menus only.
 */
export function Dock({
  canRun,
  whyNot,
  running,
  status,
  statusText,
  optionsSlot,
  controlsSlot,
  onRun,
  onCancel,
}: DockProps) {
  return (
    <DockFrame label="Run">
      <Key kind="primary" icon="play" disabled={!canRun} title={canRun ? runTip() : whyNot} onClick={onRun}>
        Run
      </Key>
      <Key
        icon="debug-stop"
        disabled={!running}
        title={running ? "Stop the run (Esc)" : "Nothing is running"}
        onClick={onCancel}
      >
        Cancel
      </Key>
      {optionsSlot}
      {controlsSlot}
      {/* Where the run is, when there is one. The slot stays mounted so its first word is announced,
          but it takes no room while it has nothing to say: a hidden placeholder left a blank patch
          beside Cancel (#341). A replay key or variable controls already widen the dock, so a run may. */}
      <span
        className={`run-status${status ? ` status-${status}` : " run-status-empty"}`}
        aria-live="polite"
        aria-atomic="true"
      >
        {status ? statusText : null}
      </span>
    </DockFrame>
  );
}

/** The debugger's keys, the same in every app, its menu and command search; written the registry's way and shown
 *  through `describe`. */
export const DEBUG_KEYS = {
  start: "Ctrl F5",
  continue: "F5",
  pause: "F6",
  over: "F10",
  into: "F11",
  out: "Shift F11",
  stop: "Shift F5",
} as const;

export type DebugDockProps = {
  /** Stopped at a line (a breakpoint, a step, Pause); false while the code runs on. */
  paused: boolean;
  /** Where it stopped: "fit.jl:12 · in solve". */
  where?: ReactNode;
  onContinue: () => void;
  onPause: () => void;
  onStepOver: () => void;
  onStepInto: () => void;
  onStepOut: () => void;
  onStop: () => void;
};

/**
 * The debug dock (REBRAND "Floating control"), the run dock's twin for a run being debugged: it floats at the
 * bottom of the editor (its parent is positioned) only while debugging. Continue is the one tinted key and
 * becomes Pause in the same place while the code runs; the steps stay, greyed, and say why; Stop is not red.
 * Where it stopped is in mono at the end.
 */
export function DebugDock({
  paused,
  where,
  onContinue,
  onPause,
  onStepOver,
  onStepInto,
  onStepOut,
  onStop,
}: DebugDockProps) {
  const step = (
    label: string,
    icon: "debug-step-over" | "debug-step-into" | "debug-step-out",
    keys: string,
    run: () => void,
  ) => (
    <Key icon={icon} disabled={!paused} title={paused ? `${label} (${keys})` : "Running: pause first"} onClick={run}>
      {label.slice(5)}
    </Key>
  );
  return (
    <div className="dock debug-dock" role="toolbar" aria-label="Debugger">
      {paused ? (
        <Key kind="primary" icon="debug-continue" title={`Continue (${DEBUG_KEYS.continue})`} onClick={onContinue}>
          Continue
        </Key>
      ) : (
        <Key kind="primary" icon="debug-pause" title={`Pause (${DEBUG_KEYS.pause})`} onClick={onPause}>
          Pause
        </Key>
      )}
      {step("Step over", "debug-step-over", DEBUG_KEYS.over, onStepOver)}
      {step("Step into", "debug-step-into", DEBUG_KEYS.into, onStepInto)}
      {step("Step out", "debug-step-out", DEBUG_KEYS.out, onStepOut)}
      <Key icon="debug-stop" title={`Stop debugging (${DEBUG_KEYS.stop})`} onClick={onStop}>
        Stop
      </Key>
      <span className="run-status" aria-live="polite" aria-atomic="true">
        {paused ? <>paused{where ? <> · {where}</> : null}</> : "running"}
      </span>
    </div>
  );
}
