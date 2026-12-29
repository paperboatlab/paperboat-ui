// A colour wheel and the key that opens it, a part of its own for any place that picks a colour (the pen in the annotate
// editor is the first). It takes a colour and reports a colour, both as `#rrggbb`, and knows nothing of what the colour is
// for. The panel holds the wheel (hue round, strength out from the middle, dimmed by the brightness, so the pixel under a
// press is the colour it gives), a brightness slider, a code to type or paste (a wrong one changes nothing and says so), and
// the caller's own ready colours, one click each. Everything is reached by keys: the arrow keys turn and strengthen the
// hue on the wheel (Shift: five steps), the slider and the code are fields, the ready colours are buttons; Escape closes the
// panel and nothing else, and the focus goes back to the key. The pure half is colorModel.ts; the paint is color.css.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Popover } from "../dialogs/Popover.tsx";
import { tabbables } from "../dialogs/modal.ts";
import { Icon } from "../icons/Icon.tsx";
import { Key } from "./Key.tsx";
import {
  BLACK,
  couldBeColor,
  DIM_FLOOR,
  handleAt,
  hexOf,
  hsvOf,
  nudge,
  parseColor,
  wheelAt,
  type Hsv,
} from "./colorModel.ts";
import { composing } from "./composing.ts";

/** A ready colour: a `#rrggbb` and its name (the button's name for a screen reader and its tip). */
export type ReadyColor = { color: string; name: string };

/**
 * What the wheel reports: the colour as `#rrggbb`, and whether the change is done. While a press drags over the wheel, a
 * key is held or the slider is moving, `done` is false (show it, don't keep it); it is true once at the end of each
 * gesture, and at once for a ready colour or a code. A caller with undo keeps one step for each `done`.
 */
export type ColorChange = (color: string, done: boolean) => void;

const WORDS = "Not a colour code. Six digits, like #d92d20; the colour stays as it was.";

/** The wheel, the slider, the code and the ready colours, for a panel or a page (ColorKey puts them in a popover). */
export function ColorWheel({
  value,
  onChange,
  ready = [],
  label = "Colour",
}: {
  /** The colour shown, `#rrggbb`. */
  value: string;
  onChange: ColorChange;
  /** Colours one click away, under the wheel (the caller's: an app's accent, the colours its marks use). */
  ready?: readonly ReadyColor[];
  /** What it picks: names the wheel's group. */
  label?: string;
}) {
  const id = useId();
  const color = parseColor(value) ?? BLACK;
  // hue, strength and brightness as the last gesture left them: a grey keeps its hue, and the handle sits where it was
  // pressed, not where 8-bit rounding puts it back; a colour that comes from outside replaces them
  const [hsv, setHsv] = useState<Hsv>(() => hsvOf(color));
  const shown = hexOf(hsv) === color ? hsv : hsvOf(color);
  const cur = useRef(shown);
  cur.current = shown;
  const asked = useRef(onChange);
  asked.current = onChange;
  const open = useRef(false); // a change made and not yet reported done: a drag, a held key
  const disc = useRef<HTMLDivElement>(null);
  const bright = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const dragging = useRef(false);

  const set = (next: Hsv, done: boolean) => {
    cur.current = next;
    setHsv(next);
    open.current = !done;
    asked.current(hexOf(next), done);
  };
  const finish = () => {
    if (!open.current) return;
    open.current = false;
    asked.current(hexOf(cur.current), true);
  };
  useEffect(() => finish, []); // a panel closed in the middle of a gesture still hands over what it has

  // ---- the wheel ----
  const press = (e: ReactPointerEvent, first: boolean) => {
    const r = disc.current?.getBoundingClientRect();
    if (!r?.width) return;
    const x = ((e.clientX - r.left) / r.width) * 2 - 1,
      y = 1 - ((e.clientY - r.top) / r.height) * 2;
    const p = wheelAt(x, y, cur.current.h);
    // near black the wheel is dimmed to nothing to press on: the first press lifts the brightness to full
    set({ h: p.h, s: p.s, v: first && cur.current.v < DIM_FLOOR ? 1 : cur.current.v }, false);
  };
  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault(); // no text selection, no focus to the page
    disc.current?.focus();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragging.current = true;
    press(e, true);
  };
  const move = (e: ReactPointerEvent) => {
    if (dragging.current) press(e, false);
  };
  const up = () => {
    if (!dragging.current) return;
    dragging.current = false;
    finish();
  };
  const arrow = (e: ReactKeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const next = nudge(cur.current, e.key, e.shiftKey);
    if (!next) return;
    e.preventDefault();
    set(next, false);
  };

  // ---- the code ----
  const [text, setText] = useState(color);
  const [bad, setBad] = useState(false);
  // what the code shows follows the colour, unless it is being typed in
  useEffect(() => {
    if (document.activeElement !== field.current) {
      setText(color);
      setBad(false);
    }
  }, [color]);
  const typed = (t: string) => {
    setText(t);
    const c = parseColor(t);
    if (c) {
      setBad(false);
      if (c !== color) set(hsvOf(c), true);
    } else setBad(!couldBeColor(t)); // not yet a code is not wrong yet; one that no more typing can mend is
  };
  const settle = () => {
    if (!text.trim()) {
      setText(color);
      return setBad(false);
    }
    const c = parseColor(text, true);
    if (!c) return setBad(true);
    setBad(false);
    setText(c);
    if (c !== color) set(hsvOf(c), true);
  };

  // the slider's own `change` is the end of its gesture: a release of the thumb, or one key
  useEffect(() => {
    const el = bright.current;
    el?.addEventListener("change", finish);
    return () => el?.removeEventListener("change", finish);
  }, []);

  const pct = Math.round(shown.v * 100);
  const at = handleAt(shown.h, shown.s);
  const style = {
    "--pb-color-full": hexOf({ ...shown, v: 1 }),
    "--pb-color-now": color,
    "--pb-color-dim": shown.v < DIM_FLOOR ? 0 : 1 - shown.v,
  } as CSSProperties;
  return (
    <div className="pb-color" style={style} role="group" aria-label={label}>
      {/* biome-ignore lint/a11y/useSemanticElements: a colour wheel is a two-way slider: no native element is */}
      <div
        ref={disc}
        className="pb-color-disc"
        role="slider"
        tabIndex={0}
        aria-label="Hue and strength"
        aria-roledescription="colour wheel"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(shown.h)}
        aria-valuetext={`Hue ${Math.round(shown.h)}°, strength ${Math.round(shown.s * 100)}%`}
        title="Arrow keys turn the hue and set the strength; Shift takes bigger steps"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={arrow}
        onKeyUp={(e) => e.key.startsWith("Arrow") && finish()}
        onBlur={finish}
      >
        <i
          className="pb-color-dot"
          style={{
            left: `${at.left}%`,
            top: `${at.top}%`,
            background: shown.v < DIM_FLOOR ? hexOf({ ...shown, v: 1 }) : color,
          }}
        />
      </div>
      <input
        ref={bright}
        className="pb-color-bright"
        type="range"
        min={0}
        max={100}
        step={1}
        value={pct}
        aria-label="Brightness"
        aria-valuetext={`${pct}%`}
        onChange={(e) => set({ ...cur.current, v: Number(e.currentTarget.value) / 100 }, false)}
      />
      <div className="pb-color-code">
        <i className="pb-color-chip pb-color-now" />
        <label className={`well${bad ? " error" : ""}`}>
          <input
            ref={field}
            value={text}
            spellCheck={false}
            autoComplete="off"
            aria-label="Colour code"
            aria-invalid={bad || undefined}
            aria-describedby={bad ? `${id}-bad` : undefined}
            onChange={(e) => typed(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || composing(e)) return;
              e.preventDefault();
              settle();
            }}
            onBlur={settle}
          />
        </label>
      </div>
      {bad && (
        <small id={`${id}-bad`} className="field-error pb-color-bad" role="alert">
          {WORDS}
        </small>
      )}
      {ready.length > 0 && (
        <div className="pb-color-ready" role="group" aria-label="Ready colours">
          {ready.map((r) => (
            <button
              key={r.name}
              type="button"
              className="pb-color-swatch"
              aria-label={r.name}
              aria-pressed={parseColor(r.color) === color}
              title={r.name}
              onClick={() => set(hsvOf(parseColor(r.color) ?? BLACK), true)}
            >
              <i className="pb-color-chip" style={{ "--ink": r.color } as CSSProperties} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * A key that shows the colour and opens the wheel in a popover under it. It closes with Escape (the focus goes back to the
 * key), a press outside, or Tab past its last field. `onOpenChange` lets a window that has keys of its own (a tool's letter,
 * Delete) stand down while it is open.
 */
export function ColorKey({
  value,
  onChange,
  ready,
  label = "Colour",
  onOpenChange,
  disabled,
  className = "",
}: {
  value: string;
  onChange: ColorChange;
  ready?: readonly ReadyColor[];
  /** What it picks: the key's name with the colour code after it, and the panel's. */
  label?: string;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const tell = useRef(onOpenChange);
  tell.current = onOpenChange;
  useEffect(() => {
    tell.current?.(open);
    return () => {
      if (open) tell.current?.(false);
    };
  }, [open]);
  const color = parseColor(value) ?? BLACK;
  // the key is where the panel was: no scrolling to it (a scroll that moves the key would close the next panel opened)
  const toKey = () => wrap.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  const close = (why?: "outside" | "escape" | "leave") => {
    setOpen(false);
    if (why === "escape") toKey();
  };
  // Tab past either end of the panel closes it and goes on from the key, as it would from any other popover
  const tab = (e: ReactKeyboardEvent) => {
    if (e.key !== "Tab" || composing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const all = tabbables(e.currentTarget as HTMLElement),
      at = document.activeElement;
    if (e.shiftKey ? at === all[0] : at === all[all.length - 1]) {
      e.preventDefault();
      setOpen(false);
      toKey();
    }
  };
  return (
    <span className={`pb-color-anchor${className ? ` ${className}` : ""}`} ref={wrap}>
      <Key
        size="sm"
        className="pb-color-key"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label} ${color}`}
        title={label}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <i className="pb-color-chip" style={{ "--ink": color } as CSSProperties} />
        <Icon name="chevron-down" />
      </Key>
      {open && (
        <Popover anchor={wrap} label={label} role="dialog" autoFocus className="pb-color-pop" onClose={close}>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: it only catches Tab leaving the panel */}
          <div onKeyDown={tab}>
            <ColorWheel value={color} onChange={onChange} ready={ready} label={label} />
          </div>
        </Popover>
      )}
    </span>
  );
}
