// The floating preview of another app's file, for an app that isn't made to show text (useFilePreview.tsx opens it):
// a window in the centre of the main view's free room, which doesn't move, isn't sized and dims nothing. Its head is a
// dialog's: the file, what it is, Open in its app, ×.
import { useLayoutEffect, useState, type RefObject } from "react";
import { DialogHead } from "../dialogs/Dialog.tsx";
import { useGivesWay } from "../dialogs/giveWay.ts";
import type { EditorSettings } from "../editor/Editor.tsx";
import { FileIcon } from "../icons/FileIcon.tsx";
import type { PbrClient } from "../pbr/client.ts";
import { pageZoom } from "../theme/scale.ts";
import { isPbr, type AppEntry } from "../workspace/morph.ts";
import { FileBody, type ReadFile } from "./FileBody.tsx";
import { kindWords, windowBox, type Box } from "./filePreviewModel.ts";
import { OpenInKey } from "./OpenInKey.tsx";
import { ResultsFile } from "./ResultsFile.tsx";

/** A file in the window: `app`, the other app it belongs to; `words`, why that app can't open it yet. */
export type Previewed = { path: string; app?: AppEntry; words?: string };

// The kit's frame parts say what is the main view and what is not, so an app passes nothing: the bay (or what an app
// marks as its main view), less the bar, the side panels and rails, the file list and the run notch.
const MAIN = [".bay", "[data-main]", "[data-focus]"];
const NOT_MAIN = ".bar, .panel.side, .rail, .page-rail, .file-rail, .hub-fly, .notch, .notch-mark";

/** Whether a press landed on the main view, which closes the window. */
export const onMainView = (t: EventTarget | null) =>
  t instanceof Element && !!t.closest(MAIN.join()) && !t.closest(NOT_MAIN);

const mainView = () => {
  for (const sel of MAIN) {
    const e = [...document.querySelectorAll<HTMLElement>(sel)].find((m) => m.getClientRects().length > 0);
    if (e) return e;
  }
  return null;
};

function measure(): Box {
  const z = pageZoom();
  const boxOf = (e: Element): Box => {
    const r = e.getBoundingClientRect();
    return { x: r.left / z, y: r.top / z, w: r.width / z, h: r.height / z };
  };
  const room = mainView();
  const list = document.querySelector(".hub-fly");
  return windowBox(
    room ? boxOf(room) : { x: 0, y: 0, w: innerWidth / z, h: innerHeight / z },
    list ? boxOf(list) : null,
  );
}

/** The window's place, kept as the room changes: the browser's window, a side panel, the file list opening. */
function usePlace(): Box {
  const [box, setBox] = useState(measure);
  useLayoutEffect(() => {
    const update = () =>
      setBox((was) => {
        const now = measure();
        return now.x === was.x && now.y === was.y && now.w === was.w && now.h === was.h ? was : now;
      });
    update();
    const room = mainView();
    const sized = new ResizeObserver(update);
    sized.observe(document.documentElement);
    if (room) sized.observe(room);
    const listed = new MutationObserver(update); // HubFiles marks the bay while its card is open
    if (room) listed.observe(room, { attributes: true, attributeFilter: ["data-hub-fly"] });
    addEventListener("resize", update);
    return () => {
      sized.disconnect();
      listed.disconnect();
      removeEventListener("resize", update);
    };
  }, []);
  return box;
}

const HEAD = 42;

export function FilePreview({
  file,
  read,
  editor,
  results,
  apps = [],
  onOpenIn,
  onClose,
  boxRef,
}: {
  file: Previewed;
  read: ReadFile;
  editor: EditorSettings;
  /** How a `.pbr` is read: with it the window draws the file. */
  results?: PbrClient;
  /** The installed apps, for a results file's maker. */
  apps?: readonly AppEntry[];
  onOpenIn: (app: AppEntry) => void;
  onClose: () => void;
  boxRef: RefObject<HTMLElement | null>;
}) {
  const at = usePlace();
  useGivesWay(boxRef);
  const { path, app, words } = file;
  const name = path.split(/[\\/]/).pop()!;
  const kind = `${kindWords(path)}, read only`;
  return (
    <section
      ref={boxRef}
      className="pb-preview"
      role="dialog"
      aria-label={`${name}, ${kind}`}
      tabIndex={-1}
      data-own-keys
      style={{ left: at.x, top: at.y, width: at.w, height: at.h }}
      onKeyDown={(e) => e.stopPropagation()} // while the window has the focus, no key acts on what is behind it
    >
      <DialogHead
        icon={<FileIcon name={name} className="pb-preview-icon" />}
        title={name}
        closeLabel="Close (Esc)"
        onClose={onClose}
        aside={app && !words && <OpenInKey app={app.name} label={app.label} onClick={() => onOpenIn(app)} />}
      >
        <small className="pb-preview-kind">{kind}</small>
      </DialogHead>
      {words && (
        <p className="pb-preview-words" role="note">
          {words}
        </p>
      )}
      {results && isPbr(path) ? (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls: the keyboard reaches it
        <div className="pb-preview-results" tabIndex={0}>
          <ResultsFile key={path} path={path} client={results} apps={apps} />
        </div>
      ) : (
        <FileBody
          key={path}
          path={path}
          read={read}
          editor={editor}
          height={at.h - HEAD}
          opensIn={words ? undefined : app?.label}
        />
      )}
    </section>
  );
}
