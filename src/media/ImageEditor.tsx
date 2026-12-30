// The image editor: the annotate editor opened on a picture (annotate/AnnotateEditor.tsx, as a picture). The picture
// turns a quarter at a time (its marks turn with it), is cropped with the one crop tool, and is drawn on with the pen,
// the arrow, the box, numbers and the rest, all by hand. It is what a workbench Dialog holds: Reset and Save stand in
// that window's bar, and its × is the way out. Save hands the app the result as a Blob of the picture's own type (PNG
// stays PNG; JPEG and WebP at quality 0.92) at its own resolution, marks painted in; the app writes it. Why a save
// didn't work stands in a line under the picture, until the next save begins or the picture is changed.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnnotateEditor, drawnFor } from "../annotate/AnnotateEditor.tsx";
import { useDiscard } from "../annotate/discard.tsx";
import { type ShotFrame, rasterize, showingTheme } from "../annotate/capture.ts";
import { commit, history, pictureScale, undo, type History } from "../annotate/editor.ts";
import type { App, Mark } from "../annotate/scene.ts";
import { turnMark } from "../annotate/turn.ts";
import { commandKey } from "../commands/commands.ts";
import { Key } from "../controls/Key.tsx";
import { useCloseGuard } from "../dialogs/Dialog.tsx";
import { useDialogKeys } from "../dialogs/windowSlots.tsx";
import { turned, type Turn } from "./crop.ts";

type State = { marks: Mark[]; turn: Turn };
const START: State = { marks: [], turn: 0 };

/** A picture turned and drawn on a canvas of `w` × `h`, from its centre. */
function paint(g: CanvasRenderingContext2D, img: HTMLImageElement, turn: Turn, w: number, h: number, k = 1) {
  g.translate(w / 2, h / 2);
  g.scale(k, k);
  g.rotate((turn * Math.PI) / 180);
  g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
}

export function ImageEditor({
  src,
  type = "image/png",
  name,
  app,
  onSave,
  onChanged,
}: {
  src: string;
  type?: string;
  name: string;
  /** Whose accent the marks take. Default: the page's (its `data-app`). */
  app?: App;
  /** Writes the picture. What it rejects with is said under the picture: an app that lets it through says it nowhere
   *  else. */
  onSave: (blob: Blob) => void | Promise<void>;
  /** Told true once something is drawn, cropped or turned, with the editor's Save to call, and false when nothing is any
   *  more (Reset, Undo) or the editor goes: what an app asks about before its window closes, and how its question saves.
   *  That `save` writes what is on screen when it is called, as the Save key does, and rejects with the reason when the
   *  picture can't be painted or `onSave` rejects. */
  onChanged?: (changed: boolean, save?: () => Promise<void>) => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null),
    [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const [h, setH] = useState<History<State>>(() => history(START));
  const [shown, setShown] = useState(src);
  const { marks, turn } = h.now;
  const who = app ?? ((document.documentElement.dataset.app as App | undefined) || "paperboat");

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setError("The picture couldn't be read.");
    i.src = src;
  }, [src]);

  const size = img ? turned(img.naturalWidth, img.naturalHeight, turn) : { w: 1, h: 1 };
  const dim = useMemo<[number, number]>(() => [size.w, size.h], [size.w, size.h]);

  // what the stage shows: the picture as it is, or turned (drawn once on a canvas)
  useEffect(() => {
    if (!img || !turn) return setShown(src);
    let url = "",
      gone = false;
    const c = document.createElement("canvas");
    c.width = size.w;
    c.height = size.h;
    paint(c.getContext("2d")!, img, turn, size.w, size.h);
    c.toBlob((b) => {
      if (b && !gone) setShown((url = URL.createObjectURL(b)));
    });
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [img, turn, src, size.w, size.h]);

  const frame = useMemo<ShotFrame>(() => ({ theme: showingTheme(), image: shown, boxes: {}, parts: [] }), [shown]);
  const drawn = (m: Mark[]) => drawnFor(m, frame, who, dim).flatMap((d) => (d ? [d] : []));

  /** A change of the picture: what was said of saving it as it was goes. */
  const change = (next: (x: History<State>) => History<State>) => {
    if (img) setError(null); // one that couldn't be read stays said
    setH(next);
  };

  const rotate = (by: 90 | -90) =>
    change((x) =>
      commit(x, {
        marks: x.now.marks.map((m) => turnMark(m, by, size.w, size.h)),
        turn: ((x.now.turn + by + 360) % 360) as Turn,
      }),
    );

  /** Paints the picture as it is now and hands it to the app; rejects with why that didn't work. */
  const write = async () => {
    if (!img) throw new Error("The picture couldn't be read.");
    setError(null);
    setBusy(true);
    try {
      const out = type === "image/jpeg" || type === "image/webp" ? type : "image/png";
      const blob = await rasterize(dim, drawn(marks), undefined, {
        app: who,
        theme: frame.theme,
        type: out,
        quality: 0.92,
        scale: pictureScale(dim),
        edge: false, // a picture has no window behind a stroke
        under: (g, c) => {
          g.save();
          g.translate(-c[0], -c[1]);
          paint(g, img, turn, size.w, size.h);
          g.restore();
        },
      });
      await onSave(blob);
    } catch (e) {
      setError(String((e as Error).message ?? e));
      throw e;
    } finally {
      setBusy(false);
    }
  };
  // one write at a time: the Save key, Ctrl S and the app's question may come together
  const writing = useRef<Promise<void>>(undefined);
  const save = () =>
    (writing.current ??= write().finally(() => {
      writing.current = undefined;
    }));
  const press = () => void save().catch(() => {}); // the editor shows why

  const bar = useDialogKeys();
  // Ctrl S saves, as in the screenshot's window
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (!commandKey(e) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "s") return;
      if (!bar?.closest(".dialog")?.contains(t) && t !== document.body) return;
      e.preventDefault();
      e.stopPropagation();
      if (changed && !busy) press();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const crop = drawn(marks).find((d) => d.kind === "crop") as { rect: [number, number, number, number] } | undefined;
  const out = crop ? crop.rect : [0, 0, size.w, size.h];
  const changed = turn !== 0 || marks.length > 0;
  const told = useRef(onChanged);
  told.current = onChanged;
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    if (!changed) return;
    told.current?.(true, () => latest.current());
    return () => told.current?.(false);
  }, [changed]);
  // closing drops the changes: asked from the Dialog the app put this in (×, Esc, a press beside it). A save doesn't
  // count here by itself (an `onSave` may answer for a failed upload too): the app closes on a save
  const discard = useDiscard(changed, `The changes to ${name} aren't saved.`);
  useCloseGuard(discard.leave);
  return (
    <>
      <AnnotateEditor
        app={who}
        picture
        size={dim}
        frame={frame}
        marks={marks}
        onChange={(m) => change((x) => commit(x, { ...x.now, marks: m }))}
        onUndo={() => change(undo)}
        canUndo={h.past.length > 0}
        onRotate={rotate}
        note={img && `${Math.round(out[2])} × ${Math.round(out[3])}`}
        below={
          error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )
        }
      />
      {bar &&
        createPortal(
          <>
            <Key size="sm" kind="quiet" onClick={() => change((x) => commit(x, START))} disabled={!changed}>
              Reset
            </Key>
            <Key size="sm" kind="primary" onClick={press} busy={busy} disabled={!img || !changed}>
              Save
            </Key>
          </>,
          bar,
        )}
      {discard.element}
    </>
  );
}
