// The Scope's caption menus: ⋯ (fit, the span, tool and draw style, window, grid, log y, what a folded caption hides,
// and the plot's Export), the trigger (edge, source, level, position, auto or single), and + tap (an output to wire in).
import type { ReactNode, RefObject } from "react";
import { describe } from "../../commands/keys.ts";
import { Select } from "../../controls/Select.tsx";
import { Popover } from "../../dialogs/Popover.tsx";
import type { MenuEntry, MenuItem } from "../../menus/Menu.tsx";
import type { Shown } from "./data.ts";
import { DRAWS, MODES } from "./traces.ts";
import type { ScopeChannel, ScopeMode, ScopeSettings, ScopeTool, TapPort, TimeSpanMode } from "./types.ts";

/** The keys a menu hangs from, whether the keyboard opened it (the focus then goes into it), and what closes it. */
type Hangs = { keys: RefObject<HTMLElement | null>; byKey: boolean; onClose: () => void };

/** A menu's box, in the kit's Popover: the panel, tile or canvas the Scope is in doesn't cut it. */
const Box = ({
  keys,
  byKey,
  onClose,
  role,
  label,
  children,
}: Hangs & { role: string; label: string; children: ReactNode }) => (
  <Popover anchor={keys} label={label} align="end" gap={8} bare autoFocus={byKey} onClose={onClose}>
    <div className="scope-pop" role={role} aria-label={label}>
      {children}
    </div>
  </Popover>
);

export type ScopeMoreMenuProps = Hangs & {
  settings: ScopeSettings;
  set: (patch: Partial<ScopeSettings>) => void;
  mode: ScopeMode;
  timeSpanMode: TimeSpanMode;
  tool: ScopeTool;
  onTool: (tool: ScopeTool) => void;
  /** The caption is folded: its keys are here instead. */
  compact: boolean;
  hasChannels: boolean;
  live: boolean;
  frozen: boolean;
  cursors: boolean;
  trigger: boolean;
  canTap: boolean;
  onFit: () => void;
  /** Tracking: a window that follows the run (`window` seconds), or squishing: the whole run. */
  onSpan: (span: "track" | "squish") => void;
  onTap: () => void;
  onFreeze: () => void;
  onCursors: () => void;
  onTrigger: () => void;
  /** The plot's ⋯ › Export items (ResultsExport.tsx). Its Results items are left out: a live source isn't a file. */
  exports: readonly MenuEntry[];
  /** Save results… in their place, when the app keeps the run's results whole. */
  saveResults?: { shortcut?: string; disabled?: boolean; why?: string };
  onSaveResults: () => void;
  onCopyCursors: () => void;
};

const isItem = (e: MenuEntry): e is MenuItem => typeof e === "object" && "id" in e;
/** The plot's Export items the Scope shows: not its Results ones, nor its Import. */
const exportItems = (entries: readonly MenuEntry[]) =>
  entries
    .filter(isItem)
    .filter((e) => e.id.startsWith("export-") || e.id === "copy-picture")
    .filter((e) => !e.id.startsWith("export-results"));

export function ScopeMoreMenu(p: ScopeMoreMenuProps) {
  const { settings, set, mode, tool, compact } = p;
  const draw = settings.draw ?? "line";
  return (
    <Box keys={p.keys} byKey={p.byKey} onClose={p.onClose} role="menu" label="More">
      <button className="opt" disabled={!p.hasChannels} onClick={p.onFit}>
        Fit graph <i>A, double-click</i>
      </button>
      {compact && (
        <div className="scope-row">
          {MODES.map((m) => (
            <button
              key={m}
              className={`opt${mode === m ? " on" : ""}`}
              onClick={() => set({ mode: m === "time" ? undefined : m })}
            >
              {m}
            </button>
          ))}
        </div>
      )}
      {mode === "time" && (
        <div className="scope-row" role="radiogroup" aria-label="Span">
          {(["track", "squish"] as const).map((m) => {
            const active = (m === "track") === (p.timeSpanMode === "tracking");
            return (
              <button
                key={m}
                role="radio"
                aria-checked={active}
                className={`opt${active ? " on" : ""}`}
                title={
                  m === "track"
                    ? "Tracking: a window of constant length follows the run"
                    : "Squishing: the whole run, so far"
                }
                onClick={() => p.onSpan(m)}
              >
                {m}
              </button>
            );
          })}
        </div>
      )}
      <div className="scope-row" role="radiogroup" aria-label="Tool">
        {(["pan", "zoom"] as const).map((t) => (
          <button
            key={t}
            role="radio"
            aria-checked={tool === t}
            className={`opt${tool === t ? " on" : ""}`}
            title={t === "pan" ? "Pan: drag to move along time and value" : "Zoom: drag a rectangle to zoom in (Z)"}
            onClick={() => p.onTool(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="scope-row" aria-label="Draw">
        {DRAWS.map((d) => (
          <button
            key={d}
            className={`opt${draw === d ? " on" : ""}`}
            onClick={() => set({ draw: d === "line" ? undefined : d })}
          >
            {d}
          </button>
        ))}
      </div>
      <label className="scope-row">
        window
        <input
          className="well"
          type="number"
          min={0}
          step="any"
          placeholder="whole run"
          defaultValue={settings.window ?? ""}
          onBlur={(e) => set({ window: Number(e.target.value) > 0 ? Number(e.target.value) : undefined })}
        />
        s
      </label>
      <label className="scope-row">
        <input type="checkbox" checked={settings.grid !== false} onChange={(e) => set({ grid: e.target.checked })} />{" "}
        grid
      </label>
      <label className="scope-row">
        <input
          type="checkbox"
          checked={!!settings.ylog}
          disabled={mode !== "time"}
          onChange={(e) => set({ ylog: e.target.checked || undefined })}
        />{" "}
        log y
      </label>
      {compact && (
        <>
          {p.canTap && (
            <button className="opt" onClick={p.onTap}>
              + tap
            </button>
          )}
          <button className={`opt${p.frozen && p.live ? " on" : ""}`} disabled={!p.live} onClick={p.onFreeze}>
            freeze
          </button>
          <button className={`opt${p.cursors ? " on" : ""}`} disabled={mode !== "time"} onClick={p.onCursors}>
            cursors
          </button>
          <button className={`opt${p.trigger ? " on" : ""}`} disabled={mode !== "time"} onClick={p.onTrigger}>
            trigger
          </button>
        </>
      )}
      <hr />
      <div className="scope-group" aria-hidden>
        Export
      </div>
      {p.saveResults && (
        <button
          className="opt"
          onClick={p.onSaveResults}
          disabled={!p.hasChannels || p.saveResults.disabled}
          title={p.saveResults.disabled ? p.saveResults.why : "The run's results, every sample, as a .pbr"}
        >
          Save results…{p.saveResults.shortcut && <i> {describe(p.saveResults.shortcut)}</i>}
        </button>
      )}
      {exportItems(p.exports).map((e) => (
        <button
          key={e.id}
          className="opt"
          disabled={!p.hasChannels || e.disabled}
          title={e.disabled ? e.why : undefined}
          onClick={() => {
            p.onClose();
            e.run();
          }}
        >
          {e.label}
          {e.shortcut && <i> {describe(e.shortcut)}</i>}
        </button>
      ))}
      <button className="opt" onClick={p.onCopyCursors} disabled={!p.cursors}>
        Copy cursor values
      </button>
    </Box>
  );
}

export type ScopeTriggerMenuProps = Hangs & {
  settings: ScopeSettings;
  set: (patch: Partial<ScopeSettings>) => void;
  channels: readonly ScopeChannel[];
  shown: readonly Shown[];
  /** Auto or single chosen: the Scope follows again, to find the next one. */
  onRearm: () => void;
  /** No trigger: the menu closes and the trigger point goes. */
  onOff: () => void;
};

export function ScopeTriggerMenu({ settings, set, channels, shown, onRearm, onOff, ...hangs }: ScopeTriggerMenuProps) {
  const trig = settings.trigger;
  return (
    <Box {...hangs} role="dialog" label="Trigger">
      <div className="scope-row">
        {(["rising", "falling"] as const).map((edge) => (
          <button
            key={edge}
            className={`opt${(trig?.edge ?? "rising") === edge ? " on" : ""}`}
            onClick={() =>
              set({
                trigger: { source: trig?.source ?? shown[0]?.c.id ?? "", level: trig?.level ?? 0, ...trig, edge },
              })
            }
          >
            {edge}
          </button>
        ))}
      </div>
      <div className="scope-row">
        source
        <Select
          label="Trigger source"
          size="sm"
          value={trig?.source ?? ""}
          onChange={(source) => set({ trigger: { level: 0, ...trig, source } })}
          options={[
            ...(!trig ? [{ value: "", label: "pick a channel", disabled: true }] : []),
            ...channels.map((c) => ({ value: c.id, label: c.label })),
          ]}
        />
      </div>
      <label className="scope-row">
        level
        <input
          className="well"
          type="number"
          step="any"
          defaultValue={trig?.level ?? 0}
          key={trig?.level}
          onBlur={(e) => trig && set({ trigger: { ...trig, level: Number(e.target.value) || 0 } })}
        />
      </label>
      <label className="scope-row">
        position
        <input
          className="well"
          type="number"
          min={0}
          max={100}
          defaultValue={trig?.position ?? 10}
          onBlur={(e) =>
            trig && set({ trigger: { ...trig, position: Math.min(100, Math.max(0, Number(e.target.value) || 0)) } })
          }
        />
        %
      </label>
      <div className="scope-row">
        {(["auto", "single"] as const).map((m) => (
          <button
            key={m}
            className={`opt${(trig?.single ? "single" : "auto") === m ? " on" : ""}`}
            disabled={!trig}
            onClick={() => {
              if (trig) {
                set({ trigger: { ...trig, single: m === "single" || undefined } });
                onRearm();
              }
            }}
          >
            {m}
          </button>
        ))}
      </div>
      <button className="opt" disabled={!trig} onClick={onOff}>
        No trigger
      </button>
    </Box>
  );
}

export type ScopeTapMenuProps = Hangs & {
  taps: readonly TapPort[];
  query: string;
  onQuery: (q: string) => void;
  onPick: (id: string) => void;
};

export function ScopeTapMenu({ taps, query, onQuery, onPick, ...hangs }: ScopeTapMenuProps) {
  const list = taps.filter((t) => t.label.toLowerCase().includes(query.toLowerCase()));
  return (
    <Box {...hangs} byKey role="dialog" label="Tap an output">
      <input className="well" placeholder="/ search outputs" value={query} onChange={(e) => onQuery(e.target.value)} />
      <div className="scope-taps">
        {list.length === 0 && <span className="muted">no outputs</span>}
        {list.slice(0, 40).map((t) => (
          <button key={t.id} className="opt" onClick={() => onPick(t.id)}>
            {t.label}
            {t.unit && <i> {t.unit}</i>}
          </button>
        ))}
      </div>
    </Box>
  );
}
