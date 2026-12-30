// What the Scope's bar opens: More (what the bar has no room for, the trigger, the grid, the scale, the curve and the
// plot's Export), the time shown (its choices, and any number of seconds) and Add signal (an output to wire in).
import { useState } from "react";
import { Segmented, Switch } from "../../controls/controls.tsx";
import { Key } from "../../controls/Key.tsx";
import { Select } from "../../controls/Select.tsx";
import { Icon } from "../../icons/Icon.tsx";
import { type MenuEntry, type MenuItem, MenuItems } from "../../menus/Menu.tsx";
import { listKeys } from "../bar/listKeys.ts";
import type { PlotBarProps } from "../bar/PlotBar.tsx";
import type { PlotSignal } from "../bar/PlotHead.tsx";
import {
  type BarPopover,
  FoldedTools,
  FoldedView,
  PlotItems,
  PlotPopover,
  PlotRow,
  PlotSignalKeys,
  type TriggerChoice,
  TriggerRows,
} from "../bar/PlotMore.tsx";
import type { PlotValues } from "../bar/values.ts";
import { DRAWS } from "./traces.ts";
import type { DrawStyle, ScopeSettings, TapPort } from "./types.ts";

const DRAW_NAMES: Record<DrawStyle, string> = {
  line: "Line",
  "line+points": "Line and points",
  points: "Points",
  smooth: "Smooth",
};

export type ScopeMoreProps = BarPopover & {
  settings: ScopeSettings;
  set: (patch: Partial<ScopeSettings>) => void;
  /** The step the bar took (bar/fit.ts): what it no longer holds is here. */
  level: number;
  /** Opens the time shown's list, from its row here when the bar has no room for its key. */
  onSpan: () => void;
  /** A short Scope: its signals' keys are here, its screen has their names only. */
  signals?: { list: readonly PlotSignal[]; values: PlotValues; onSignal: (id: string) => void; onAdd?: () => void };
  bar: Pick<PlotBarProps, "freeze" | "view" | "span" | "tool" | "onTool" | "onFit" | "fitDisabled" | "measure">;
  /** The trigger, when the run has time on its x axis. */
  trigger?: TriggerChoice;
  /** The scale is of use in time only. */
  time: boolean;
  /** The plot's Export items (ResultsExport.tsx). Its Results items are left out: a live source isn't a file. */
  exports: readonly MenuEntry[];
  /** Save results… in their place, when the app keeps the run's results whole. */
  saveResults?: { shortcut?: string; disabled?: boolean; why?: string; run: () => void };
  hasChannels: boolean;
  /** Copy cursor values: none with no cursors. */
  onCopyCursors?: () => void;
};

const isItem = (e: MenuEntry): e is MenuItem => typeof e === "object" && "id" in e;
/** The plot's Export items the Scope shows: not its Results ones, nor its Import. */
const exportItems = (entries: readonly MenuEntry[]) =>
  entries
    .filter(isItem)
    .filter((e) => e.id.startsWith("export-") || e.id === "copy-picture")
    .filter((e) => !e.id.startsWith("export-results"));

export function ScopeMore(p: ScopeMoreProps) {
  const { settings, set, level, bar, trigger } = p;
  const items: MenuEntry[] = [
    ...(p.saveResults
      ? [
          {
            id: "save-results",
            label: "Save results…",
            shortcut: p.saveResults.shortcut,
            disabled: !p.hasChannels || p.saveResults.disabled,
            why: p.saveResults.disabled ? p.saveResults.why : undefined,
            hint: "The run's results, every sample, as a .pbr",
            run: p.saveResults.run,
          },
        ]
      : []),
    ...exportItems(p.exports).map((e) => ({ ...e, disabled: !p.hasChannels || e.disabled })),
    {
      id: "copy-cursors",
      label: "Copy cursor values",
      disabled: !p.onCopyCursors,
      run: () => p.onCopyCursors?.(),
    },
  ];
  return (
    <PlotPopover label="More" anchor={p.anchor} byKey={p.byKey} onClose={p.onClose}>
      {p.signals && (
        <PlotSignalKeys
          signals={p.signals.list}
          values={p.signals.values}
          onSignal={p.signals.onSignal}
          onAdd={p.signals.onAdd}
        />
      )}
      <FoldedView level={level} view={bar.view} />
      {level >= 3 && bar.span && (
        <PlotRow label="Time shown">
          <Key size="sm" aria-haspopup="dialog" data-tip="Time shown" onClick={p.onSpan}>
            {bar.span.label}
            <Icon name="chevron-down" className="pb-plot-caret" />
          </Key>
        </PlotRow>
      )}
      <FoldedTools level={level} bar={bar} />
      {trigger && <TriggerRows level={level} trigger={trigger} />}
      <PlotRow label="Grid">
        <span data-tip="Grid" data-tip-keys="G">
          <Switch label="Grid" checked={settings.grid !== false} onChange={(grid) => set({ grid })} />
        </span>
      </PlotRow>
      <PlotRow label="Scale">
        <Segmented
          size="sm"
          label="Scale"
          disabled={!p.time}
          value={settings.ylog ? "log" : "linear"}
          onChange={(scale) => set({ ylog: scale === "log" || undefined })}
          options={[
            { value: "linear", label: "Linear" },
            { value: "log", label: "Log" },
          ]}
        />
      </PlotRow>
      <PlotRow label="Curve">
        <Select
          label="Curve"
          size="sm"
          value={settings.draw ?? "line"}
          onChange={(draw) => set({ draw: draw === "line" ? undefined : draw })}
          options={DRAWS.map((d) => ({ value: d, label: DRAW_NAMES[d] }))}
        />
      </PlotRow>
      <hr />
      <PlotItems label="Export" items={[{ group: "Export" }, ...items]} onClose={p.onClose} />
    </PlotPopover>
  );
}

export type ScopeSpanProps = BarPopover & {
  items: MenuEntry[];
  /** The last seconds the screen shows (none: the whole run), and a number typed for them. */
  seconds: number | undefined;
  onSeconds: (seconds: number | undefined) => void;
};

/** The time shown: its choices, and under them any number of seconds. */
export function ScopeSpan({ items, seconds, onSeconds, ...hangs }: ScopeSpanProps) {
  return (
    <PlotPopover {...hangs} label="Time shown" size="narrow">
      <PlotItems label="Time shown" items={items} onClose={hangs.onClose} />
      <hr />
      <label className="pb-plot-seconds">
        <span>Seconds</span>
        <Seconds value={seconds} onChange={onSeconds} onDone={hangs.onClose} />
      </label>
    </PlotPopover>
  );
}

/** Any number of seconds for the time shown; empty: the whole run. Set as the field is left, or at Enter. */
function Seconds({
  value,
  onChange,
  onDone,
}: {
  value: number | undefined;
  onChange: (s: number | undefined) => void;
  /** After Enter. */
  onDone: () => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const n = Number(text);
    onChange(text.trim() && n > 0 && Number.isFinite(n) ? n : undefined);
    setText(null);
  };
  return (
    <span className="well sm">
      <input
        type="text"
        inputMode="decimal"
        aria-label="Seconds shown"
        placeholder="whole run"
        value={text ?? String(value ?? "")}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault(); // else the same press goes on to the key the focus returns to, and opens the list again
          commit();
          onDone();
        }}
      />
      <em>s</em>
    </span>
  );
}

export type ScopeAddProps = BarPopover & {
  taps: readonly TapPort[];
  onPick: (id: string) => void;
};

/** Add signal: an output to wire into the Scope, found by name. */
export function ScopeAddSignal({ taps, onPick, ...hangs }: ScopeAddProps) {
  const [query, setQuery] = useState("");
  const list = taps.filter((t) => t.label.toLowerCase().includes(query.toLowerCase()));
  return (
    <PlotPopover {...hangs} label="Add a signal" byKey>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: ↓ ↑ from the search go into the list */}
      <div className="pb-plot-list" onKeyDown={listKeys}>
        <label className="well sm">
          <input placeholder="/ search outputs" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {list.length === 0 && <span className="muted">no outputs</span>}
        <div className="pb-plot-items pb-plot-taps" role="menu" aria-label="Outputs">
          <MenuItems
            items={list.slice(0, 40).map((t) => ({ id: t.id, label: t.label, meta: t.unit, run: () => onPick(t.id) }))}
            onPick={(run) => run()}
          />
        </div>
      </div>
    </PlotPopover>
  );
}
