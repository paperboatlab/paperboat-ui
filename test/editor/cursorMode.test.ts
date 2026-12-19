// CodeMirror cursor mode bridge: maps Vim and Helix modes (N, I, V, R, SEL) into CursorIndicator props
// and tracks live mode changes + caret viewport coords cleanly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { getCM } from "@replit/codemirror-vim";
import { resetMode as helixNormal } from "codemirror-helix";
import { JSDOM } from "jsdom";
import {
  CURSOR_MODES,
  EMPTY_CURSOR_MODE,
  cursorIndicatorPropsOf,
  cursorModeBridge,
  helixModeInfo,
  vimModeInfo,
  type CursorModeSnapshot,
} from "../../src/editor/cursorMode.ts";
import { keymapMode } from "../../src/editor/settings.ts";

test("vimModeInfo maps Vim modes and subModes to compact glyphs and tones", () => {
  assert.deepEqual(vimModeInfo(), CURSOR_MODES.normal);
  assert.deepEqual(vimModeInfo("normal"), { kind: "normal", label: "N", name: "Normal", tone: "neutral" });
  assert.deepEqual(vimModeInfo("insert"), { kind: "insert", label: "I", name: "Insert", tone: "accent" });
  assert.deepEqual(vimModeInfo("replace"), { kind: "replace", label: "R", name: "Replace", tone: "danger" });
  assert.deepEqual(vimModeInfo("visual"), { kind: "visual", label: "V", name: "Visual", tone: "accent" });
  assert.deepEqual(vimModeInfo("visual", "linewise"), {
    kind: "visual-line",
    label: "V",
    name: "Visual Line",
    tone: "accent",
  });
  assert.deepEqual(vimModeInfo("visual block"), {
    kind: "visual-block",
    label: "V",
    name: "Visual Block",
    tone: "accent",
  });
});

test("helixModeInfo maps Helix mode types (0 Normal, 1 Insert, 4 Select)", () => {
  assert.deepEqual(helixModeInfo(0), CURSOR_MODES.normal);
  assert.deepEqual(helixModeInfo(1), CURSOR_MODES.insert);
  assert.deepEqual(helixModeInfo(4), { kind: "select", label: "SEL", name: "Select", tone: "accent" });
  assert.deepEqual(helixModeInfo(undefined), CURSOR_MODES.normal);
});

test("cursorIndicatorPropsOf converts snapshots into ready-to-spread CursorIndicatorProps", () => {
  assert.equal(cursorIndicatorPropsOf(EMPTY_CURSOR_MODE).visible, false);
  assert.equal(cursorIndicatorPropsOf(EMPTY_CURSOR_MODE).anchor, null);

  const anchor = { top: 120, bottom: 140, left: 200, right: 202 };
  const bounds = { top: 50, bottom: 500, left: 40, right: 700 };
  const snap: CursorModeSnapshot = { mode: CURSOR_MODES.select, anchor, bounds, focused: true };
  assert.deepEqual(cursorIndicatorPropsOf(snap), {
    anchor,
    label: "SEL",
    glyphStyle: "mono",
    tone: "accent",
    hint: undefined,
    visible: true,
    placement: { bounds },
    announce: undefined,
  });
  assert.equal(cursorIndicatorPropsOf(snap, { showHint: true, announce: true }).hint, "Select");
  assert.equal(cursorIndicatorPropsOf(snap, { showHint: true, announce: true }).announce, "Select");
  assert.equal(cursorIndicatorPropsOf({ ...snap, focused: false }).visible, false);
});

test("cursorModeBridge tracks Vim and Helix mode transitions and caret coords in an EditorView", () => {
  const dom = new JSDOM("<!doctype html><div id=host></div>", { pretendToBeVisual: true });
  const prev = new Map<string, PropertyDescriptor | undefined>();
  const patchGlobal = (k: string, value: unknown) => {
    prev.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
    Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  };
  patchGlobal("window", dom.window);
  patchGlobal("document", dom.window.document);
  patchGlobal("HTMLElement", dom.window.HTMLElement);
  patchGlobal("Element", dom.window.Element);
  patchGlobal("Node", dom.window.Node);
  patchGlobal("MutationObserver", dom.window.MutationObserver);
  patchGlobal("getComputedStyle", dom.window.getComputedStyle.bind(dom.window));
  patchGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  patchGlobal("cancelAnimationFrame", () => {});
  patchGlobal("addEventListener", dom.window.addEventListener.bind(dom.window));
  patchGlobal("removeEventListener", dom.window.removeEventListener.bind(dom.window));

  const host = dom.window.document.getElementById("host")!;

  const makeView = (keymap: "standard" | "vim" | "helix", onSnap: (s: CursorModeSnapshot) => void) => {
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: "hello world",
        extensions: [keymapMode(keymap), cursorModeBridge(keymap, onSnap)],
      }),
    });
    Object.defineProperty(view, "hasFocus", { get: () => true, configurable: true });
    view.scrollDOM.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 600,
        bottom: 400,
        width: 600,
        height: 400,
        toJSON: () => ({}),
      }) as DOMRect;
    view.coordsAtPos = () => ({ top: 100, bottom: 120, left: 80, right: 82 });
    return view;
  };

  try {
    // Standard keymap emits no modal mode
    const stdSnaps: CursorModeSnapshot[] = [];
    const stdView = makeView("standard", (s) => stdSnaps.push(s));
    stdView.dispatch({ selection: { anchor: 2 } });
    assert.equal(stdSnaps.at(-1)?.mode ?? null, null);
    stdView.destroy();

    // Helix keymap tracks Normal -> Insert -> Select transitions via helix mode effects
    const hxSnaps: CursorModeSnapshot[] = [];
    const hxView = makeView("helix", (s) => hxSnaps.push(s));
    hxView.dispatch({ selection: { anchor: 1 } });
    assert.equal(hxSnaps.at(-1)?.mode?.label, "N");
    assert.deepEqual(hxSnaps.at(-1)?.anchor, { top: 100, bottom: 120, left: 80, right: 82 });

    const helixEffectType = (helixNormal as unknown as { type: { of: (v: unknown) => unknown } }).type;
    hxView.dispatch({ effects: helixEffectType.of({ type: 1 }) as never });
    assert.equal(hxSnaps.at(-1)?.mode?.label, "I");
    hxView.dispatch({ effects: helixEffectType.of({ type: 4 }) as never });
    assert.equal(hxSnaps.at(-1)?.mode?.label, "SEL");
    hxView.destroy();
    assert.deepEqual(hxSnaps.at(-1), EMPTY_CURSOR_MODE, "clears snapshot on destroy");

    // Vim keymap tracks vim-mode-change events
    const vimSnaps: CursorModeSnapshot[] = [];
    const vimView = makeView("vim", (s) => vimSnaps.push(s));
    vimView.dispatch({ selection: { anchor: 1 } });
    assert.equal(vimSnaps.at(-1)?.mode?.label, "N");
    const cm = getCM(vimView)!;
    assert.ok(cm, "vim adapter attached");
    cm.signal("vim-mode-change", { mode: "insert" });
    assert.equal(vimSnaps.at(-1)?.mode?.label, "I");
    cm.signal("vim-mode-change", { mode: "replace" });
    assert.equal(vimSnaps.at(-1)?.mode?.label, "R");
    assert.equal(vimSnaps.at(-1)?.mode?.tone, "danger");
    cm.signal("vim-mode-change", { mode: "visual", subMode: "linewise" });
    assert.equal(vimSnaps.at(-1)?.mode?.label, "V");
    assert.equal(vimSnaps.at(-1)?.mode?.name, "Visual Line");

    // Off-screen caret hides anchor while keeping bounds
    vimView.coordsAtPos = () => ({ top: 500, bottom: 520, left: 80, right: 82 });
    vimView.dispatch({ selection: { anchor: 3 } });
    assert.equal(vimSnaps.at(-1)?.anchor, null, "scrolled-away caret yields null anchor");
    vimView.destroy();
  } finally {
    for (const [k, desc] of prev) {
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete (globalThis as Record<string, unknown>)[k];
    }
  }
});
