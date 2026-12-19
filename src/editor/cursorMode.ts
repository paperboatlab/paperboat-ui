// Optional CodeMirror mode bridge for CursorIndicator: tracks Vim and Helix modal states (N, I, V, R, SEL)
// alongside the caret's viewport rect and scrollport bounds so editors can drive CursorIndicator without
// duplicating mode detection or coordinate plumbing.
import { useEffect, useMemo, useState } from "react";
import { StateField, type Extension, type StateEffect } from "@codemirror/state";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { getCM } from "@replit/codemirror-vim";
import { resetMode as helixNormal } from "codemirror-helix";
import type { CursorIndicatorProps } from "../dialogs/CursorIndicator.tsx";
import type { CursorRect, CursorTone } from "../dialogs/cursorIndicatorModel.ts";
import type { EditorSettings } from "./settings.ts";

export type EditorKeymap = EditorSettings["keymap"];
export type CursorModeKind = "normal" | "insert" | "visual" | "visual-line" | "visual-block" | "replace" | "select";

export type CursorModeInfo = {
  kind: CursorModeKind;
  /** Compact glyph rendered in CursorIndicator ("N", "I", "V", "R", "SEL"). */
  label: string;
  /** Human-readable mode name for optional hints or screen-reader announcements. */
  name: string;
  /** Suggested CursorIndicator tone. */
  tone: CursorTone;
};

export type CursorModeSnapshot = {
  mode: CursorModeInfo | null;
  /** Caret rect in viewport px from `view.coordsAtPos`, or null when unfocused/unmeasured/scrolled out of view. */
  anchor: CursorRect | null;
  /** Editor scrollport rect in viewport px (for `placement.bounds` clamping), or null when unavailable. */
  bounds: CursorRect | null;
  /** Whether the editor view currently has focus. */
  focused: boolean;
};

export const CURSOR_MODES: Record<CursorModeKind, CursorModeInfo> = {
  normal: { kind: "normal", label: "N", name: "Normal", tone: "neutral" },
  insert: { kind: "insert", label: "I", name: "Insert", tone: "accent" },
  visual: { kind: "visual", label: "V", name: "Visual", tone: "accent" },
  "visual-line": { kind: "visual-line", label: "V", name: "Visual Line", tone: "accent" },
  "visual-block": { kind: "visual-block", label: "V", name: "Visual Block", tone: "accent" },
  replace: { kind: "replace", label: "R", name: "Replace", tone: "danger" },
  select: { kind: "select", label: "SEL", name: "Select", tone: "accent" },
};

export const EMPTY_CURSOR_MODE: CursorModeSnapshot = {
  mode: null,
  anchor: null,
  bounds: null,
  focused: false,
};

/** Maps a Vim mode string (from `vim-mode-change` or `cm.state.vim.mode`) to CursorModeInfo. */
export function vimModeInfo(mode?: string, subMode?: string): CursorModeInfo {
  const m = (mode ?? "normal").toLowerCase().trim();
  const sub = (subMode ?? "").toLowerCase().trim();
  if (m === "insert") return CURSOR_MODES.insert;
  if (m === "replace") return CURSOR_MODES.replace;
  if (m === "visual line" || (m === "visual" && sub === "linewise")) return CURSOR_MODES["visual-line"];
  if (m === "visual block" || (m === "visual" && sub === "blockwise")) return CURSOR_MODES["visual-block"];
  if (m === "visual") return CURSOR_MODES.visual;
  return CURSOR_MODES.normal;
}

/** Maps a Helix mode type number (`0` Normal, `1` Insert, `4` Select) to CursorModeInfo. */
export function helixModeInfo(type?: number): CursorModeInfo {
  if (type === 1) return CURSOR_MODES.insert;
  if (type === 4) return CURSOR_MODES.select;
  return CURSOR_MODES.normal;
}

/** Converts a `CursorModeSnapshot` directly into `CursorIndicatorProps`. */
export function cursorIndicatorPropsOf(
  snapshot: CursorModeSnapshot,
  options?: { showHint?: boolean; announce?: boolean },
): CursorIndicatorProps {
  const active = Boolean(snapshot.focused && snapshot.mode && snapshot.anchor);
  return {
    anchor: active ? snapshot.anchor : null,
    label: snapshot.mode?.label,
    glyphStyle: "mono",
    tone: snapshot.mode?.tone ?? "neutral",
    hint: options?.showHint ? snapshot.mode?.name : undefined,
    visible: active,
    placement: snapshot.bounds ? { bounds: snapshot.bounds } : undefined,
    announce: options?.announce && snapshot.focused && snapshot.mode ? snapshot.mode.name : undefined,
  };
}

/** Extracts the numeric Helix mode type from a Helix mode effect, or undefined for other effects. */
const helixEffectType = (e: StateEffect<unknown>): number | undefined => {
  if ((e as { type?: unknown }).type !== (helixNormal as { type?: unknown }).type) return undefined;
  const val = e.value as { type?: unknown } | undefined;
  return typeof val?.type === "number" ? val.type : undefined;
};

const helixModeField = StateField.define<number>({
  create: () => 0,
  update(value, tr) {
    let next = value;
    for (const effect of tr.effects) {
      const t = helixEffectType(effect);
      if (t !== undefined) next = t;
    }
    return next;
  },
});

function sameRect(a: CursorRect | null, b: CursorRect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.right === b.right;
}

function sameSnapshot(a: CursorModeSnapshot, b: CursorModeSnapshot): boolean {
  return (
    a.focused === b.focused &&
    a.mode?.kind === b.mode?.kind &&
    sameRect(a.anchor, b.anchor) &&
    sameRect(a.bounds, b.bounds)
  );
}

function readCaret(view: EditorView): { anchor: CursorRect | null; bounds: CursorRect | null } {
  const sr = view.scrollDOM.getBoundingClientRect();
  const hasBounds = sr.width > 0 && sr.height > 0;
  const bounds: CursorRect | null = hasBounds
    ? { top: sr.top, bottom: sr.bottom, left: sr.left, right: sr.right }
    : null;

  let coords: CursorRect | null = null;
  try {
    const c = view.coordsAtPos(view.state.selection.main.head);
    if (c) coords = { top: c.top, bottom: c.bottom, left: c.left, right: c.right };
  } catch {
    coords = null;
  }

  if (coords && bounds) {
    const offScreen =
      coords.bottom < bounds.top ||
      coords.top > bounds.bottom ||
      coords.right < bounds.left ||
      coords.left > bounds.right;
    if (offScreen) coords = null;
  }

  return { anchor: coords, bounds };
}

/**
 * CodeMirror extension that tracks modal state (for Vim and Helix) plus the caret rect and scrollport bounds,
 * emitting deduplicated `CursorModeSnapshot` updates to `onChange`.
 */
export function cursorModeBridge(keymap: EditorKeymap, onChange: (snapshot: CursorModeSnapshot) => void): Extension {
  const plugin = ViewPlugin.define((view) => {
    let last: CursorModeSnapshot = EMPTY_CURSOR_MODE;
    let cm: ReturnType<typeof getCM> = null;
    let vimMode: CursorModeInfo = CURSOR_MODES.normal;
    let raf = 0;

    const currentMode = (): CursorModeInfo | null => {
      if (keymap === "standard") return null;
      if (keymap === "helix") return helixModeInfo(view.state.field(helixModeField, false));
      return vimMode;
    };

    const emit = () => {
      const focused = view.hasFocus;
      const mode = currentMode();
      const { anchor, bounds } = focused && mode ? readCaret(view) : { anchor: null, bounds: null };
      const next: CursorModeSnapshot = { mode, anchor, bounds, focused };
      if (!sameSnapshot(last, next)) {
        last = next;
        onChange(next);
      }
    };

    const scheduleEmit = () => {
      if (raf) cancelAnimationFrame(raf);
      if (typeof requestAnimationFrame === "function") {
        raf = requestAnimationFrame(() => {
          raf = 0;
          emit();
        });
      } else {
        emit();
      }
    };

    const onVimMode = (e: { mode?: string; subMode?: string }) => {
      vimMode = vimModeInfo(e.mode, e.subMode);
      emit();
    };

    const attachVim = () => {
      const now = keymap === "vim" ? getCM(view) : null;
      if (now === cm) return;
      if (cm) cm.off("vim-mode-change", onVimMode);
      cm = now;
      if (cm) {
        vimMode = vimModeInfo(cm.state.vim?.mode);
        cm.on("vim-mode-change", onVimMode);
      }
    };

    const onScrollOrResize = () => scheduleEmit();
    view.scrollDOM.addEventListener("scroll", onScrollOrResize, { passive: true });
    if (typeof addEventListener === "function") addEventListener("resize", onScrollOrResize);

    attachVim();
    emit();

    return {
      update(u: ViewUpdate) {
        attachVim();
        if (
          u.docChanged ||
          u.selectionSet ||
          u.focusChanged ||
          u.geometryChanged ||
          u.viewportChanged ||
          (keymap === "helix" && u.startState.field(helixModeField, false) !== u.state.field(helixModeField, false))
        ) {
          emit();
        }
      },
      destroy() {
        if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
        if (cm) cm.off("vim-mode-change", onVimMode);
        view.scrollDOM.removeEventListener("scroll", onScrollOrResize);
        if (typeof removeEventListener === "function") removeEventListener("resize", onScrollOrResize);
        if (!sameSnapshot(last, EMPTY_CURSOR_MODE)) {
          last = EMPTY_CURSOR_MODE;
          onChange(EMPTY_CURSOR_MODE);
        }
      },
    };
  });

  return keymap === "helix" ? [helixModeField, plugin] : plugin;
}

/**
 * React hook pairing `cursorModeBridge` with local state: pass `extension` into `<Editor extra={extension} />`
 * and spread `cursorIndicatorPropsOf(snapshot)` into `<CursorIndicator />`.
 */
export function useCursorMode(keymap: EditorKeymap): {
  snapshot: CursorModeSnapshot;
  extension: Extension;
} {
  const [snapshot, setSnapshot] = useState<CursorModeSnapshot>(EMPTY_CURSOR_MODE);
  const extension = useMemo(() => cursorModeBridge(keymap, setSnapshot), [keymap]);
  useEffect(() => {
    if (keymap === "standard") setSnapshot(EMPTY_CURSOR_MODE);
  }, [keymap]);
  return { snapshot, extension };
}
