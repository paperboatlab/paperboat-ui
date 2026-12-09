// The Scope caption's keys: the modes, + tap, freeze and trigger (folded into ⋯ when the caption is narrow), the
// plot's tools as Plot2D has them (always in view), and ⋯.
import type { RefObject } from "react";
import { Icon } from "../../icons/Icon.tsx";
import { MODES } from "./traces.ts";
import type { ScopeMode, ScopeTool } from "./types.ts";

export type ScopeKeysProps = {
  keys: RefObject<HTMLSpanElement | null>;
  /** Folded: only the tools and ⋯. */
  compact: boolean;
  mode: ScopeMode;
  onMode: (mode: ScopeMode) => void;
  tool: ScopeTool;
  onPan: () => void;
  onZoom: () => void;
  live: boolean;
  /** Frozen by the user, or not live. */
  isFrozen: boolean;
  frozen: boolean;
  onFreeze: () => void;
  trigger: boolean;
  onTrigger: (key: HTMLElement) => void;
  canTap: boolean;
  onTap: (key: HTMLElement) => void;
  hasChannels: boolean;
  cursors: boolean;
  onCursors: () => void;
  grid: boolean;
  onGrid: () => void;
  onFit: () => void;
  moreOpen: boolean;
  onMore: (key: HTMLElement) => void;
};

export function ScopeKeys(p: ScopeKeysProps) {
  const { mode, tool } = p;
  return (
    <span className="scope-keys" ref={p.keys}>
      {!p.compact && (
        <>
          <span className="scope-modes" role="radiogroup" aria-label="Mode">
            {MODES.map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={mode === m}
                className={mode === m ? "on" : ""}
                onClick={() => p.onMode(m)}
              >
                {m}
              </button>
            ))}
          </span>
          <i className="scope-sep" />
          {p.canTap && (
            <button title="Wire an output into this Scope" onClick={(e) => p.onTap(e.currentTarget)}>
              + tap
            </button>
          )}
          <button
            className={p.isFrozen && p.live ? "on" : ""}
            aria-pressed={p.frozen && p.live}
            disabled={!p.live}
            title="Freeze or follow (F)"
            onClick={p.onFreeze}
          >
            freeze
          </button>
          <button
            className={p.trigger ? "on" : ""}
            aria-pressed={p.trigger}
            disabled={mode !== "time"}
            title="Trigger (T)"
            onClick={(e) => p.onTrigger(e.currentTarget)}
          >
            trigger
          </button>
          <i className="scope-sep" />
        </>
      )}
      {/* The plot's tools, as Plot2D has them (Articula, Julix): always in view, never folded. */}
      <span className="scope-tools" role="group" aria-label="Tools">
        <button
          className={`pb-plot2d-btn${tool === "pan" ? " on" : ""}`}
          aria-pressed={tool === "pan"}
          title="Pan: drag to move along time and value"
          aria-label="Pan"
          onClick={p.onPan}
        >
          <Icon name="move" size={13} />
        </button>
        <button
          className={`pb-plot2d-btn${tool === "zoom" ? " on" : ""}`}
          aria-pressed={tool === "zoom"}
          title="Box zoom: drag a rectangle (Z)"
          aria-label="Box zoom"
          onClick={p.onZoom}
        >
          <Icon name="zoom-in" size={13} />
        </button>
        <button
          className={`pb-plot2d-btn${p.cursors ? " on" : ""}`}
          aria-pressed={p.cursors}
          disabled={mode !== "time" || !p.hasChannels}
          title="Two cursors and their deltas (C)"
          onClick={p.onCursors}
        >
          A/B
        </button>
        <button
          className={`pb-plot2d-btn${p.grid ? " on" : ""}`}
          aria-pressed={p.grid}
          title="Grid (G)"
          onClick={p.onGrid}
        >
          grid
        </button>
        <button
          className="pb-plot2d-btn"
          disabled={!p.hasChannels}
          title="Fit the graph (A, double-click)"
          aria-label="Fit the graph"
          onClick={p.onFit}
        >
          <Icon name="screen-full" size={13} />
        </button>
      </span>
      <button
        title="More"
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={p.moreOpen}
        onClick={(e) => p.onMore(e.currentTarget)}
      >
        ⋯
      </button>
    </span>
  );
}
