// Screenshot and annotate, the same in every app (design hub: "Annotating inside the apps"): the View menu, or Ctrl K, asks
// what to capture (the window, a panel or a region; light, dark or both; the window's size or the docs' 1440 × 900),
// the browser captures this tab, and the capture opens in a window over the dimmed app with the kit's marks on the
// app's parts. Copy puts a PNG on the clipboard; Save… writes the images and the scene file (Shots' format) into the
// open folder's screenshots/; Retake captures the live window again and puts each mark back on its part. An app wires
// it in with `useScreenshot`: its commands go in the app's registry and its element in the tree; the app only says how
// to write files (`save`) and, if it can, how Shots would open the same view (`setup`). screenshotModel.ts is its pure half.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { commandKey, describe as describeKeys, type Command } from "../commands/commands.ts";
import { Segmented, Switch } from "../controls/controls.tsx";
import { AskDialog, type Ask } from "../dialogs/AskDialog.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import { useModal } from "../dialogs/modal.ts";
import { kitToast } from "../feedback/catalogue.ts";
import { inPaperboatWindow } from "../workspace/workspaceModel.ts";
import { needsHttps } from "../plainHttp.ts";
import type { ToastNews } from "../feedback/toastModel.ts";
import { AnnotateEditor, drawnFor } from "./AnnotateEditor.tsx";
import { useDiscard } from "./discard.tsx";
import { describe, type Point, type Rect, type Suggestion } from "./anchor.ts";
import {
  CaptureNotThisTab,
  CaptureRefused,
  captureFrames,
  copyImage,
  rasterize,
  resizeWindow,
  showingTheme,
  tabSource,
  type Captured,
  type FrameSource,
  type Resize,
  type ShotFrame,
} from "./capture.ts";
import { commit, history, lastOf, partAt, undo, type History } from "./editor.ts";
import { sceneAnchors, type Drawn } from "./resolve.ts";
import { installSceneRunner } from "./runner.ts";
import type { App, Mark, Scene, Theme } from "./scene.ts";
import {
  DOCS_SIZE,
  defaultName,
  freeName,
  replaced,
  partName,
  screenshotCommands,
  shotDefaults,
  shotFiles,
  shotScene,
  shotSceneToml,
  shotThemes,
  validName,
  type SceneSetup,
  type ShotFormat,
  type ShotOptions,
} from "./screenshotModel.ts";
import { composing } from "../controls/composing.ts";

/** A file Save writes: its path in the open folder ("screenshots/run-a-cell-light.webp") and its bytes. */
export type ShotFile = { path: string; data: Blob };

export type ScreenshotOptions = {
  /** The app the window is: the marks take its accent, and the scene names it. */
  app: App;
  /** Writes the files into the open folder (each path is relative to it, under screenshots/). None while no folder
   *  is open: Save… is greyed and says why. */
  save?: ((files: ShotFile[]) => Promise<void>) | null;
  /** The files in the open folder, by their path in it ("screenshots/run-light.webp"; others are passed over, so the
   *  app's whole list does): read as Save… opens and again at Save, so the name offered is free and a typed one that
   *  is there asks before it is replaced. Without it the kit knows only what this window saved, and offers a name
   *  with the seconds. */
  existing?: () => readonly string[] | Promise<readonly string[]>;
  /** The open folder's name, in the window's head and the Save dialog. */
  folder?: string;
  /** What Shots needs to open the same view (the open file, the steps), read at Save. Default: the app on the folder. */
  setup?: () => SceneSetup;
  /** Where frames come from. Default: the browser's capture of this tab (it asks every time). */
  source?: (o: { pointer: boolean }) => Promise<FrameSource>;
  /** Whether the capture asks first, which the capture dialog says. Default: in a browser tab it does; a Paperboat
   *  window (the Launcher, a window it opened, a remote hub's too) is given its own capture with no prompt. */
  asks?: boolean;
  /** How the window takes the docs' size. Default: window.resizeTo. */
  resize?: Resize;
  /** Says what happened: give it the app's toasts' `show`. */
  notify?: (t: ToastNews) => void;
  /** Where the commands sit. Default: View. */
  menu?: string;
  group?: string;
};

type Shot = {
  captured: Captured;
  options: ShotOptions;
  marks: History;
  /** Each mark as it was drawn before the last Retake: where a mark whose part is gone waits. */
  last: (Drawn | undefined)[];
  /** The marks `last` was taken of. */
  was: Mark[];
  theme: Theme;
  /** The marks as they need no keeping: those it opened with, then those last saved or copied. */
  kept: string;
  /** The files it has saved, in lower case: saved again under its own name, it replaces them without asking. */
  own?: ReadonlySet<string>;
};

const asKept = (marks: readonly Mark[]) => JSON.stringify(marks);

/** Replace filesystem permission failures with advice that doesn't expose the destination path. */
function screenshotSaveError(error: unknown): string {
  const e = error as { code?: string; message?: string } | null;
  const detail = e?.message ?? String(error);
  if (e?.code === "EROFS" || /(?:^|: )read-only file system(?:$| \[)/i.test(detail))
    return "The destination folder is read-only. Choose another folder.";
  if (
    e?.code === "EACCES" ||
    e?.code === "EPERM" ||
    /(?:^|: )(permission denied|operation not permitted|permission is denied)(?:$|[, :] |:| \[)/i.test(detail)
  )
    return "You don’t have permission to save here. Choose another folder.";
  return detail;
}

const twoFrames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
const sizeWords = ([w, h]: [number, number]) => `${w} × ${h}`;

/** The capture dialog: what, which theme, what size, what to leave out, the last choices filled in. */
function CaptureDialog({
  start,
  asks,
  onCapture,
  onClose,
}: {
  start: ShotOptions;
  asks: boolean;
  onCapture: (o: ShotOptions) => void;
  onClose: () => void;
}) {
  const [o, setO] = useState(start);
  const showing = showingTheme();
  const set = (p: Partial<ShotOptions>) => setO((x) => ({ ...x, ...p }));
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  return (
    <Dialog
      type="form"
      title="Screenshot"
      className="shot-ask"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="key" onClick={onClose}>
            Cancel
          </button>
          {/* biome-ignore lint/a11y/noAutofocus: Enter captures, as its key says; the focus on × made Enter close it */}
          <button type="button" className="key primary" autoFocus onClick={() => onCapture(o)}>
            Capture<kbd>Enter</kbd>
          </button>
        </>
      }
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Enter anywhere in the dialog captures, as its key says */}
      <div
        className="shot-form"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.shiftKey) {
            e.preventDefault();
            onCapture(o);
          }
        }}
      >
        <span className="shot-label">What</span>
        <Segmented
          label="What to capture"
          value={o.what}
          onChange={(what) => set({ what })}
          options={[
            { value: "window", label: "The window" },
            { value: "panel", label: "A panel", hint: "Pick one part of the window on the frozen capture" },
            { value: "region", label: "A region", hint: "Drag a region on the frozen capture" },
          ]}
        />
        <span className="shot-label">Theme</span>
        <div className="shot-field">
          <Segmented
            label="Theme"
            value={o.themes}
            onChange={(themes) => set({ themes })}
            options={[
              { value: "light", label: showing === "light" ? "Light (as it is)" : "Light" },
              { value: "dark", label: showing === "dark" ? "Dark (as it is)" : "Dark" },
              { value: "both", label: "Light and dark" },
            ]}
          />
          {o.themes !== showing && (
            <small className="shot-note">
              For {o.themes === "both" ? "the other theme" : cap(o.themes)} the window switches for a moment, then back.
            </small>
          )}
        </div>
        <span className="shot-label">Size</span>
        <div className="shot-field">
          <Segmented
            label="Size"
            value={o.size}
            onChange={(size) => set({ size })}
            options={[
              { value: "window", label: `The window's, ${sizeWords([innerWidth, innerHeight])}` },
              { value: "docs", label: `The docs', ${sizeWords(DOCS_SIZE)}` },
            ]}
          />
          {o.size === "docs" && <small className="shot-note">The window is resized for the capture, then back.</small>}
        </div>
        <span className="shot-label">Leave out</span>
        <label className="shot-switch">
          <Switch
            label="Leave out toasts, the pointer and this dialog"
            checked={o.leaveOut}
            onChange={(leaveOut) => set({ leaveOut })}
          />
          Toasts, the pointer and this dialog
        </label>
      </div>
      <p className="shot-info">
        {asks
          ? "Your browser asks first, every time: a page can see itself only after you say yes. Nothing leaves this computer."
          : "Only this window is captured, never another window or the screen. Nothing leaves this computer."}
      </p>
    </Dialog>
  );
}

/** A panel or a region, picked on the frozen capture: the part under the pointer lights up with its name. */
function Picker({
  frame,
  mode,
  onPick,
  onCancel,
}: {
  frame: ShotFrame;
  mode: "panel" | "region";
  onPick: (crop: Mark | null) => void;
  onCancel: () => void;
}) {
  const [hover, setHover] = useState<Suggestion | null>(null);
  const [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null);
  const over = useRef<HTMLDivElement>(null);
  useModal(over);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        onPick(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onPick, onCancel]);
  const pt = (e: { clientX: number; clientY: number }): Point => [Math.round(e.clientX), Math.round(e.clientY)];
  const box = (r: Rect) => ({ left: r[0], top: r[1], width: r[2], height: r[3] });
  const area = (d: { from: Point; to: Point }): Rect => [
    Math.min(d.from[0], d.to[0]),
    Math.min(d.from[1], d.to[1]),
    Math.abs(d.to[0] - d.from[0]),
    Math.abs(d.to[1] - d.from[1]),
  ];
  const dragged = drag && (Math.abs(drag.to[0] - drag.from[0]) > 4 || Math.abs(drag.to[1] - drag.from[1]) > 4);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: picking on the frozen capture is a pointer's work; Enter and Esc are its keys
    <div
      ref={over}
      className="shot-picker"
      data-own-keys
      onPointerDown={(e) => setDrag({ from: pt(e), to: pt(e) })}
      onPointerMove={(e) => {
        if (drag) setDrag({ ...drag, to: pt(e) });
        setHover(mode === "panel" ? partAt(frame.parts, pt(e)) : null);
      }}
      onPointerUp={(e) => {
        if (!drag) return;
        const d = { ...drag, to: pt(e) };
        setDrag(null);
        if (Math.abs(d.to[0] - d.from[0]) > 4 || Math.abs(d.to[1] - d.from[1]) > 4)
          onPick({ kind: "crop", rect: area(d) });
        else if (mode === "panel") {
          const p = partAt(frame.parts, d.from);
          if (p) onPick({ kind: "crop", on: p.anchor });
        }
      }}
    >
      <img src={frame.image} alt="The window, frozen" draggable={false} />
      <div className="shot-picker-bar">
        <b>{mode === "panel" ? "A panel" : "A region"}</b>
        {mode === "panel" && <span>Click one to capture it</span>}
        <span>drag for a region</span>
        <kbd>Enter</kbd>
        <span>the whole window</span>
        <kbd>Esc</kbd>
        <span>cancels</span>
      </div>
      {hover && !dragged && <div className="shot-hover" style={box(hover.rect)} />}
      {hover && !dragged && (
        <div className="shot-hover-name" style={{ left: hover.rect[0], top: hover.rect[1] + hover.rect[3] + 4 }}>
          <b>{partName(hover)}</b>
          <span>
            {hover.tag} · {describe(hover.anchor)}
          </span>
        </div>
      )}
      {drag && dragged && <div className="shot-drag" style={box(area(drag))} />}
    </div>
  );
}

/** Save…: the name, the format, the scene beside the images, and the files it writes. */
function SaveDialog({
  folder,
  themes,
  start,
  clash,
  onSave,
  onClose,
}: {
  folder?: string;
  themes: Theme[];
  /** The name offered. */
  start: string;
  /** The files among these that Save would replace, and hasn't been told it may. */
  clash: (paths: string[]) => Promise<string[]>;
  onSave: (name: string, format: ShotFormat, scene: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(start);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [format, setFormat] = useState<ShotFormat>("webp");
  const [scene, setScene] = useState(true);
  const [busy, setBusy] = useState(false);
  const ok = validName(name);
  const save = () => {
    setBusy(true);
    onSave(name, format, scene).finally(() => setBusy(false));
  };
  const go = async () => {
    if (!ok || busy) return;
    setBusy(true);
    // null: the folder couldn't be read (said), so nothing is written over blind
    const there = await clash(shotFiles(name, themes, format, scene)).catch(() => null);
    setBusy(false);
    if (!there) return;
    if (!there.length) return save();
    setAsk({
      title: `Replace ${name}?`,
      note: `Already there: ${there.join(", ")}.`,
      ok: "Replace",
      danger: true, // the focus starts on Cancel
      run: save,
    });
  };
  const box = (
    <Dialog
      type="form"
      title="Save into the open folder"
      className="shot-save"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="key" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="key primary"
            disabled={!ok || busy}
            aria-busy={busy || undefined}
            onClick={go}
          >
            Save<kbd>Enter</kbd>
          </button>
        </>
      }
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Enter saves, as its key says */}
      <div
        className="shot-form"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !composing(e)) {
            e.preventDefault();
            go();
          }
        }}
      >
        <label className="shot-label" htmlFor="shot-name">
          Name
        </label>
        <div className="shot-field">
          <span className={`well${ok ? "" : " error"}`}>
            <input
              id="shot-name"
              value={name}
              spellCheck={false}
              // biome-ignore lint/a11y/noAutofocus: the dialog asks for this one word
              autoFocus
              onFocus={(e) => e.target.select()}
              onChange={(e) => setName(e.target.value.trim())}
            />
          </span>
          {!ok && <small className="field-error">Letters, digits, - _ and . only</small>}
        </div>
        <span className="shot-label">Folder</span>
        <code className="shot-folder">{folder ? `${folder}/screenshots/` : "screenshots/"}</code>
        <span className="shot-label">Format</span>
        <Segmented
          label="Format"
          value={format}
          onChange={setFormat}
          options={[
            { value: "webp", label: "WebP" },
            { value: "png", label: "PNG" },
          ]}
        />
        <span className="shot-label">Themes</span>
        <span>{themes.length > 1 ? "light and dark (both were captured)" : themes[0]}</span>
        <span className="shot-label">Scene</span>
        <label className="shot-switch">
          <Switch label="Save the scene beside it" checked={scene} onChange={setScene} />
          Save the scene beside it, so it can be retaken
        </label>
      </div>
      <div className="shot-writes">
        <span className="group-label">Writes</span>
        {shotFiles(ok ? name : "…", themes, format, scene).map((f) => (
          <code key={f}>{f}</code>
        ))}
      </div>
    </Dialog>
  );
  return (
    <>
      {box}
      {ask && <AskDialog ask={ask} onClose={() => setAsk(null)} />}
    </>
  );
}

/**
 * Screenshot and annotate for an app: `commands` go in the app's registry (annotate, the clipboard, Retake), `element`
 * in its tree. Sets `window.paperboatScenes` (the scene runner Shots calls in the page).
 */
export function useScreenshot(o: ScreenshotOptions): { commands: Command[]; element: ReactNode } {
  const opts = useRef(o);
  opts.current = o;
  const [asking, setAsking] = useState(false);
  const [choices, setChoices] = useState<ShotOptions | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [picking, setPicking] = useState<{ captured: Captured; options: ShotOptions } | null>(null);
  const [shot, setShot] = useState<Shot | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<{ name: string } | null>(null);
  // what this window saved, by folder: there for certain, whatever the app's list says
  const written = useRef(new Set<string>());
  // `other`: what the browser shared instead of this tab (paperboat-ui#274), in the catalogue's words
  const [trouble, setTrouble] = useState<{
    refused: boolean;
    why: string;
    options: ShotOptions;
    other?: ToastNews;
  } | null>(null);
  const shotRef = useRef(shot);
  shotRef.current = shot;

  useEffect(() => {
    installSceneRunner();
  }, []);

  const say = (t: ToastNews) => opts.current.notify?.(t);

  /** Captures with `options`; `marks` are the ones to keep on their parts (Retake). */
  const take = useCallback(async (options: ShotOptions, marks: Mark[] = []): Promise<Captured | null> => {
    setAsking(false);
    setCapturing(true);
    await twoFrames(); // the dialog and the window gone from the screen first
    let source: FrameSource | null = null;
    try {
      source = await (opts.current.source ?? tabSource)({ pointer: !options.leaveOut });
      const anchors = sceneAnchors({ marks } as Scene);
      return await captureFrames({
        source,
        themes: shotThemes(options, showingTheme()),
        anchors,
        size: options.size === "docs" ? DOCS_SIZE : undefined,
        resize: opts.current.resize ?? resizeWindow,
        leaveOut: options.leaveOut,
      });
    } catch (e) {
      const refused = e instanceof CaptureRefused || ["NotAllowedError", "AbortError"].includes((e as Error).name);
      const other =
        e instanceof CaptureNotThisTab ? kitToast("kit.msg.capture-not-this-tab", { surface: e.surface }) : undefined;
      setTrouble({ refused, why: (e as Error).message, options, other });
      return null;
    } finally {
      await source?.stop();
      setCapturing(false);
    }
  }, []);

  const begin = useCallback(
    async (options: ShotOptions) => {
      setChoices(options);
      setTrouble(null);
      const captured = await take(options);
      if (!captured) return;
      if (options.what !== "window") {
        setPicking({ captured, options });
        return;
      }
      setShot({
        captured,
        options,
        marks: history([]),
        kept: asKept([]),
        last: [],
        was: [],
        theme: captured.frames[0].theme,
      });
      setOpen(true);
    },
    [take],
  );

  const annotate = useCallback(() => {
    if (shotRef.current && open) return; // the window is open already
    setAsking(true);
  }, [open]);

  const retake = useCallback(async () => {
    const s = shotRef.current;
    if (!s) return;
    setOpen(false);
    const marks = s.marks.now;
    const before = s.captured.frames.find((f) => f.theme === s.theme) ?? s.captured.frames[0];
    const last = drawnFor(marks, before, opts.current.app, s.captured.size);
    const captured = await take(s.options, marks);
    if (!captured) {
      setOpen(true);
      return;
    }
    const theme = captured.frames.some((f) => f.theme === s.theme) ? s.theme : captured.frames[0].theme;
    setShot({ ...s, captured, last, was: marks, theme });
    setOpen(true);
    const now = drawnFor(
      marks,
      captured.frames.find((f) => f.theme === theme) ?? captured.frames[0],
      opts.current.app,
      captured.size,
    );
    const gone = now.filter((d) => !d).length;
    if (marks.length)
      say(gone ? kitToast("kit.msg.retaken-gone", { gone, marks: marks.length }) : kitToast("kit.msg.retaken"));
  }, [take]);

  const copyWindow = useCallback(async () => {
    const theme = showingTheme();
    const captured = await take({ what: "window", themes: theme, size: "window", leaveOut: true });
    if (!captured) return;
    try {
      const f = captured.frames[0];
      await copyImage(await rasterize(captured.size, [], f.image, { app: opts.current.app, theme: f.theme }));
      say({ title: "Screenshot copied", detail: `The window, ${sizeWords(captured.size)}, as a PNG`, state: "done" });
    } catch (e) {
      say({ title: "Couldn't copy the screenshot", detail: (e as Error).message, state: "failed" });
    }
  }, [take]);

  const edit = (marks: Mark[]) => setShot((s) => (s ? { ...s, marks: commit(s.marks, marks) } : s));
  const frame = shot ? (shot.captured.frames.find((f) => f.theme === shot.theme) ?? shot.captured.frames[0]) : null;
  const placed = shot && frame ? drawnFor(shot.marks.now, frame, o.app, shot.captured.size) : [];
  const waiting = placed.filter((d) => !d).length;

  const copy = useCallback(async () => {
    const s = shotRef.current;
    if (!s) return;
    const f = s.captured.frames.find((x) => x.theme === s.theme) ?? s.captured.frames[0];
    try {
      const drawn = drawnFor(s.marks.now, f, opts.current.app, s.captured.size).flatMap((d) => (d ? [d] : []));
      await copyImage(await rasterize(s.captured.size, drawn, f.image, { app: opts.current.app, theme: f.theme }));
      setShot((x) => x && { ...x, kept: asKept(s.marks.now) });
      say({ title: "Screenshot copied", detail: `The ${f.theme} one, with its marks, as a PNG`, state: "done" });
    } catch (e) {
      say({ title: "Couldn't copy the screenshot", detail: (e as Error).message, state: "failed" });
    }
  }, []);

  /** The files known to be in the open folder, in lower case. */
  const filesThere = async () => {
    const { existing, folder = "" } = opts.current;
    const mine = [...written.current].filter((k) => k.startsWith(`${folder}\n`)).map((k) => k.slice(folder.length + 1));
    return new Set([...((await existing?.()) ?? []), ...mine].map((f) => f.toLowerCase()));
  };
  const looking = useRef(false);
  const openSave = async () => {
    if (looking.current) return;
    looking.current = true;
    const { app, existing } = opts.current;
    // a list that can't be read: the seconds still keep the name free, and Save asks again
    const there = await filesThere().catch(() => null);
    looking.current = false;
    setSaving({ name: freeName(defaultName(app, new Date(), !existing || !there), there ?? new Set()) });
  };
  const openSaveRef = useRef(openSave);
  openSaveRef.current = openSave;

  const clash = async (paths: string[]) => {
    try {
      return replaced(paths, await filesThere(), shotRef.current?.own);
    } catch (e) {
      say({ title: "Couldn't save the screenshot", detail: screenshotSaveError(e), state: "failed" });
      throw e;
    }
  };

  const write = async (name: string, format: ShotFormat, withScene: boolean) => {
    const s = shotRef.current;
    const save = opts.current.save;
    if (!s || !save) return;
    const app = opts.current.app;
    const themes = s.captured.frames.map((f) => f.theme);
    try {
      const files: ShotFile[] = [];
      const paths = shotFiles(name, themes, format, withScene);
      for (const [i, f] of s.captured.frames.entries()) {
        const drawn = drawnFor(s.marks.now, f, app, s.captured.size).flatMap((d) => (d ? [d] : []));
        files.push({
          path: paths[i],
          data: await rasterize(s.captured.size, drawn, f.image, { app, theme: f.theme, type: `image/${format}` }),
        });
      }
      if (withScene) {
        const scene = shotScene({
          app,
          name,
          size: s.captured.size,
          themes,
          marks: s.marks.now,
          setup: opts.current.setup?.(),
        });
        files.push({
          path: paths[paths.length - 1],
          data: new Blob([shotSceneToml(scene)], { type: "application/toml" }),
        });
      }
      await save(files);
      for (const p of paths) written.current.add(`${opts.current.folder ?? ""}\n${p}`);
      const own = paths.map((p) => p.toLowerCase());
      setShot((x) => x && { ...x, kept: asKept(s.marks.now), own: new Set([...(x.own ?? []), ...own]) });
      setSaving(null);
      say({
        title: `Saved ${files.length} files in screenshots/`,
        detail: files.map((f) => f.path.replace(/^screenshots\//, "")).join(" · "),
        state: "done",
      });
    } catch (e) {
      say({ title: "Couldn't save the screenshot", detail: screenshotSaveError(e), state: "failed" });
    }
  };

  const saveWhy = !o.save
    ? "Open a folder to save into"
    : waiting
      ? `${waiting} ${waiting === 1 ? "mark waits" : "marks wait"} for a part: put ${waiting === 1 ? "it" : "them"} on a part, keep ${waiting === 1 ? "it" : "them"} where ${waiting === 1 ? "it was" : "they were"}, or delete ${waiting === 1 ? "it" : "them"}`
      : "";

  const discard = useDiscard(!!shot && asKept(shot.marks.now) !== shot.kept, "The marks aren't saved or copied.");

  // Ctrl C and Ctrl S while the window is open (ahead of the app's own Ctrl S), when the focus isn't in a field
  useEffect(() => {
    if (!open || saving || discard.asking) return;
    const onKey = (e: KeyboardEvent) => {
      if (!commandKey(e) || e.altKey || e.shiftKey) return;
      const k = e.key.toLowerCase();
      const t = e.target as HTMLElement | null;
      const field = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
      if (k === "s") {
        e.preventDefault();
        e.stopPropagation();
        if (!saveWhy) void openSaveRef.current();
      } else if (k === "c" && !field && !getSelection()?.toString()) {
        e.preventDefault();
        e.stopPropagation();
        void copy();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, saving, discard.asking, saveWhy, copy]);

  const commands = useMemo(() => {
    const all = screenshotCommands({
      menu: o.menu,
      group: o.group,
      onAnnotate: annotate,
      onCopy: () => void copyWindow(),
      onRetake: () => void retake(),
      canRetake: !!shot,
    });
    // a page over plain http can't capture its tab: the commands say so instead of failing
    if (opts.current.source || navigator.mediaDevices) return all;
    return all.map((c) => ({ ...c, enabled: false, why: needsHttps("A screenshot") }));
  }, [o.menu, o.group, annotate, copyWindow, retake, shot]);

  const app = o.app;
  const element = (
    <>
      {asking && (
        <CaptureDialog
          start={choices ?? shotDefaults(showingTheme())}
          asks={o.asks ?? !inPaperboatWindow()}
          onCapture={(c) => void begin(c)}
          onClose={() => setAsking(false)}
        />
      )}
      {picking && !capturing && (
        <Picker
          frame={picking.captured.frames[0]}
          mode={picking.options.what === "region" ? "region" : "panel"}
          onCancel={() => setPicking(null)}
          onPick={(crop) => {
            const { captured, options } = picking;
            setPicking(null);
            setShot({
              captured,
              options,
              marks: history(crop ? [crop] : []),
              kept: asKept(crop ? [crop] : []),
              last: [],
              was: [],
              theme: captured.frames[0].theme,
            });
            setOpen(true);
          }}
        />
      )}
      {trouble && !capturing && (
        <Dialog
          type="question"
          title="Screenshot and annotate"
          onClose={() => setTrouble(null)}
          foot={trouble.refused ? "A capture with no prompt: shots run <scene> (Shots, headless)" : undefined}
          actions={
            <>
              <button type="button" className="key" onClick={() => setTrouble(null)}>
                Close
              </button>
              <button
                type="button"
                className="key"
                onClick={() => {
                  setTrouble(null);
                  setAsking(true);
                }}
              >
                Change the choices…
              </button>
              <button
                type="button"
                className="key primary"
                onClick={() => {
                  const t = trouble;
                  setTrouble(null);
                  void begin(t.options);
                }}
              >
                Try again
              </button>
            </>
          }
        >
          {trouble.other ? (
            <p className="shot-trouble" data-msg={trouble.other.msg}>
              <b>{trouble.other.title}</b>
              {trouble.other.detail}
            </p>
          ) : (
            <p className="shot-trouble">
              <b>{trouble.refused ? "The browser didn't share the window" : "Nothing was captured"}</b>
              {trouble.refused
                ? "Nothing was captured. Try again: the browser will ask again, and a page can see itself only after you say yes."
                : trouble.why}
            </p>
          )}
        </Dialog>
      )}
      {shot && open && frame && !capturing && (
        <Dialog
          type="workbench"
          title="Screenshot and annotate"
          tags={[sizeWords(shot.captured.size)]}
          className="shot-window"
          wait={!!saving}
          onClose={() => discard.leave(() => setOpen(false))}
          aside={
            <span className="shot-aside">
              {shot.captured.frames.length > 1 && (
                <Segmented
                  label="Theme shown"
                  size="sm"
                  value={shot.theme}
                  onChange={(theme) => setShot((s) => (s ? { ...s, theme } : s))}
                  options={shot.captured.frames.map((f) => ({
                    value: f.theme,
                    label: f.theme === "light" ? "Light" : "Dark",
                  }))}
                />
              )}
              {o.folder && <span>{o.folder}</span>}
            </span>
          }
          actions={
            <>
              <button type="button" className="key" onClick={() => discard.leave(() => setOpen(false))}>
                Close
              </button>
              <button
                type="button"
                className="key quiet"
                title="A new screenshot, with other choices (what, theme, size)"
                onClick={() =>
                  discard.leave(() => {
                    setOpen(false);
                    setAsking(true);
                  })
                }
              >
                New…
              </button>
              <button
                type="button"
                className="key"
                onClick={() => void retake()}
                title={kitToast("kit.msg.retake").title}
              >
                Retake
              </button>
              <button type="button" className="key" onClick={() => void copy()}>
                Copy<kbd>{describeKeys("Ctrl C")}</kbd>
              </button>
              <button
                type="button"
                className="key primary"
                disabled={!!saveWhy}
                title={saveWhy || "Save the images and the scene file into the open folder"}
                onClick={() => void openSave()}
              >
                Save…<kbd>{describeKeys("Ctrl S")}</kbd>
              </button>
            </>
          }
        >
          <AnnotateEditor
            app={app}
            size={shot.captured.size}
            frame={frame}
            marks={shot.marks.now}
            last={lastOf(shot.marks.now, shot.was, shot.last)}
            canUndo={shot.marks.past.length > 0}
            onUndo={() => setShot((s) => (s ? { ...s, marks: undo(s.marks) } : s))}
            onChange={edit}
          />
        </Dialog>
      )}
      {discard.element}
      {saving && shot && (
        <SaveDialog
          folder={o.folder}
          themes={shot.captured.frames.map((f) => f.theme)}
          start={saving.name}
          clash={clash}
          onSave={write}
          onClose={() => setSaving(null)}
        />
      )}
    </>
  );
  return { commands, element };
}
