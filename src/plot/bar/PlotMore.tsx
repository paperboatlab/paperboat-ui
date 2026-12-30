// What a plot's More holds: what the bar folded away, rows with a name in front of each control, then groups of items
// (its Export); and the trigger's settings, from the bar's chip or the T key.
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { Segmented, Switch } from "../../controls/controls.tsx";
import { Key } from "../../controls/Key.tsx";
import { NumberField } from "../../controls/NumberField.tsx";
import { Select } from "../../controls/Select.tsx";
import { Popover } from "../../dialogs/Popover.tsx";
import { type MenuEntry, MenuItems } from "../../menus/Menu.tsx";
import { tipsRef } from "../../menus/tips.ts";
import { LEVELS } from "./fit.ts";
import { FitKey, FreezeKey, MeasureKey, type PlotBarProps, ToolChoice } from "./PlotBar.tsx";
import { listKeys } from "./listKeys.ts";
import { onlyOne } from "./onlyOne.ts";
import { type PlotHeadProps, type PlotSignal, SignalKey } from "./PlotHead.tsx";

/** A popover over the bar, from the key `anchor` holds. */
export type BarPopover = { anchor: RefObject<HTMLElement | null>; byKey: boolean; onClose: () => void };

/** A plot's popovers: More, the trigger's settings, Add signal, the time shown. */
export type PlotMenu = "more" | "trigger" | "add" | "span";

/** Which popover is open, one at a time, and the key it hangs from. Closing gives the focus back when it was inside
 *  the popover: to that key, or to what `open` was told (the plot, for a popover a letter opened). One whose key goes
 *  away or folds (the plot gets low, a trigger is turned off from elsewhere) closes, the focus to the plot. */
export function usePlotMenu() {
  const [menu, setMenu] = useState<PlotMenu | "">("");
  const byKey = useRef(false); // the keyboard opened it
  const opener = useRef<HTMLElement | null>(null);
  const back = useRef<HTMLElement | null>(null);
  const plot = useRef<HTMLElement | null>(null); // the plot round the key, which takes the keys F, T and the others
  const me = useRef({});
  const close = () => {
    const inside = document.activeElement?.closest(".pop-float");
    setMenu("");
    if (inside) back.current?.focus();
  };
  /** Opens a popover, or closes it when it is open. `from`: the key pressed (none: from inside another one). */
  const open = (
    name: PlotMenu,
    from?: HTMLElement | null,
    keyboard = !!document.activeElement?.matches(":focus-visible"),
    to = from,
  ) => {
    if (menu === name) return close();
    if (from) opener.current = from;
    if (to) back.current = to;
    plot.current = (to ?? from)?.closest<HTMLElement>("[tabindex]:not(button, input)") ?? plot.current;
    byKey.current = keyboard;
    onlyOne(me.current, () => setMenu(""));
    setMenu(name);
  };
  // folding is a change of the plot's own state, so each render is where a key can have gone
  useLayoutEffect(() => {
    const key = opener.current;
    if (!menu || !key || key.getClientRects().length) return;
    // a key hidden this moment may still hold the focus: the browser takes it off at its next frame
    const at = document.activeElement;
    const held = at === document.body || key.contains(at) || !!at?.closest(".pop-float");
    setMenu("");
    if (held) plot.current?.focus({ preventScroll: true });
  });
  const hangs: BarPopover = { anchor: opener, byKey: byKey.current, onClose: close };
  return { menu, open, close, hangs };
}

export function PlotPopover({
  label,
  anchor,
  byKey,
  onClose,
  size,
  children,
}: BarPopover & { label: string; size?: "narrow" | "wide"; children: ReactNode }) {
  return (
    <Popover
      anchor={anchor}
      label={label}
      role="dialog"
      align="end"
      autoFocus={byKey}
      className={size ? `pb-plot-pop pb-plot-${size}` : "pb-plot-pop"}
      onClose={onClose}
    >
      <div className="pb-plot-tips" ref={tipsRef}>
        {children}
      </div>
    </Popover>
  );
}

/** A setting: its name, then its control. */
export function PlotRow({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="pb-plot-row">
      {label !== undefined && <span>{label}</span>}
      {children}
    </div>
  );
}

/** Items as a menu has them, a group's name (Export) among them. An item runs once the popover has closed. */
export function PlotItems({ label, items, onClose }: { label: string; items: MenuEntry[]; onClose: () => void }) {
  return (
    <div className="pb-plot-items" role="menu" aria-label={label} onKeyDown={listKeys}>
      <MenuItems
        items={items}
        onPick={(run) => {
          onClose();
          run();
        }}
      />
    </div>
  );
}

/** The view, when the bar has no room for it (fit.ts). */
export function FoldedView({ level, view }: { level: number; view: PlotBarProps["view"] }) {
  if (level < 3 || !view) return null;
  return (
    <PlotRow label="View">
      <Segmented
        size="sm"
        label="View"
        value={view.value}
        onChange={view.onChange}
        options={view.options.map((o) => ({ value: o.value, label: o.label, hint: o.hint }))}
      />
    </PlotRow>
  );
}

/** A short plot's signals and Add signal, in More: its row has no room for their keys. `children`: the plot's other
 *  keys of that row (Compare). */
export function PlotSignalKeys({
  signals,
  values,
  onSignal,
  onAdd,
  children,
}: Pick<PlotHeadProps, "values" | "children"> & {
  signals: readonly PlotSignal[];
  onSignal: (id: string) => void;
  onAdd?: () => void;
}) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: ↑↓ Home End among its keys, which take the focus
    <div className="pb-plot-keys" onKeyDown={listKeys}>
      {signals.map((s) => (
        <SignalKey key={s.id} signal={s} values={values} onPress={onSignal} />
      ))}
      {onAdd && (
        <Key size="sm" icon="add" aria-haspopup="dialog" data-tip="Add a signal to this plot" onClick={onAdd}>
          Add signal
        </Key>
      )}
      {children}
    </div>
  );
}

/** What a drag does and the keys the bar has no room for. */
export function FoldedTools({
  level,
  bar,
}: {
  level: number;
  bar: Pick<PlotBarProps, "freeze" | "tool" | "onTool" | "wheel" | "onFit" | "fitDisabled" | "measure">;
}) {
  if (level < 4) return null;
  return (
    <>
      {bar.tool && bar.onTool && (
        <PlotRow label="Drag to">
          <ToolChoice tool={bar.tool} wheel={bar.wheel} onTool={bar.onTool} />
        </PlotRow>
      )}
      <div className="pb-plot-keys">
        {level >= LEVELS && bar.freeze && <FreezeKey {...bar.freeze} />}
        {level >= LEVELS && bar.onFit && <FitKey onFit={bar.onFit} disabled={bar.fitDisabled} />}
        {bar.measure && <MeasureKey {...bar.measure} />}
      </div>
    </>
  );
}

export type TriggerChoice = {
  value: TriggerValue | undefined;
  sources: readonly { id: string; name: string }[];
  onChange: (next: Partial<TriggerValue> | undefined) => void;
};

/** The trigger's edge; all its settings when the bar has no chip that opens them (fit.ts). */
export function TriggerRows({ level, trigger }: { level: number; trigger: TriggerChoice }) {
  if (level >= 5) return <TriggerForm {...trigger} />;
  return (
    <PlotRow label="Trigger">
      <span data-tip="Trigger" data-tip-keys="T">
        <Select
          label="Trigger"
          size="sm"
          value={trigger.value?.edge ?? "off"}
          onChange={(edge) => trigger.onChange(edge === "off" ? undefined : { edge })}
          options={[
            { value: "off", label: "Off" },
            { value: "rising", label: "Rising edge" },
            { value: "falling", label: "Falling edge" },
          ]}
        />
      </span>
    </PlotRow>
  );
}

export type TriggerValue = {
  edge: "rising" | "falling";
  source: string;
  /** The level it crosses, and where on the screen (percent from the left): a plot that draws the level as a line to
   *  drag has neither. */
  level?: number;
  position?: number;
  /** Once, then hold. */
  single?: boolean;
};

/** The trigger's settings, each once; `onChange` with none turns it off. */
export function TriggerForm({ value, sources, onChange }: TriggerChoice) {
  return (
    <>
      <PlotRow label="Trigger">
        <span data-tip="Trigger" data-tip-keys="T">
          <Segmented
            size="sm"
            label="Trigger edge"
            value={value?.edge ?? "off"}
            onChange={(edge) => onChange(edge === "off" ? undefined : { edge })}
            options={[
              { value: "off", label: "Off" },
              { value: "rising", label: "Rising" },
              { value: "falling", label: "Falling" },
            ]}
          />
        </span>
      </PlotRow>
      {value && (
        <>
          <PlotRow label="Signal">
            <Select
              label="Trigger signal"
              size="sm"
              value={value.source}
              onChange={(source) => onChange({ source })}
              options={sources.map((s) => ({ value: s.id, label: s.name }))}
            />
          </PlotRow>
          {value.level !== undefined && (
            <PlotRow label="Level">
              <label className="well sm" data-tip="Trigger level. Drag it at the plot's right edge">
                <NumberField value={value.level} aria-label="Trigger level" onChange={(level) => onChange({ level })} />
              </label>
            </PlotRow>
          )}
          {value.position !== undefined && (
            <PlotRow label="From left">
              <label className="well sm">
                <NumberField
                  value={value.position}
                  valid={(v) => v >= 0 && v <= 100}
                  aria-label="Trigger place from the left, percent"
                  onChange={(position) => onChange({ position })}
                />
                <em>%</em>
              </label>
            </PlotRow>
          )}
          <PlotRow label="Once">
            <Switch label="Once" checked={!!value.single} onChange={(single) => onChange({ single })} />
          </PlotRow>
        </>
      )}
    </>
  );
}
