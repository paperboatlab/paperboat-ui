// What the preview window shows of a file (FilePreview.tsx): code and notes as read-only text in the kit's editor, a
// picture, a flow drawn; else a line saying it can't be shown. It reads the file itself, up to a size.
import { useEffect, useRef, useState } from "react";
import { FlowPreview } from "../canvas/FlowPreview.tsx";
import { Editor, type EditorSettings } from "../editor/Editor.tsx";
import { languageFor } from "../editor/lang/index.ts";
import { parseFlow, parsePss, type FlowFileGraph } from "../flowfile.ts";
import { extOf, fileIconFor } from "../icons/fileTypes.ts";
import { Icon } from "../icons/Icon.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { useThemeVersion } from "../theme/theme.tsx";
import { asText, PICTURE_LIMIT, readUpTo, showsAs, TEXT_LIMIT, wraps } from "./filePreviewModel.ts";

/** The app's server reading a file of the workspace. */
export type ReadFile = (path: string, signal: AbortSignal) => Promise<Response>;

type Read =
  | { as: "reading" }
  | { as: "text"; text: string; note?: string }
  | { as: "flow"; graph: FlowFileGraph }
  | { as: "picture"; url: string }
  | { as: "none" }
  | { as: "big" }
  | { as: "failed"; why: string };

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function load(path: string, read: ReadFile, signal: AbortSignal): Promise<Read> {
  const how = showsAs(path);
  if (how === "none") return { as: "none" };
  const res = await read(path, signal);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = await readUpTo(res, how === "picture" ? PICTURE_LIMIT : TEXT_LIMIT);
  if (!bytes) return { as: "big" };
  if (how === "picture") {
    const ext = extOf(path);
    const type = `image/${ext === "svg" ? "svg+xml" : ext === "jpg" ? "jpeg" : ext}`;
    return { as: "picture", url: URL.createObjectURL(new Blob([bytes as BlobPart], { type })) };
  }
  const text = asText(bytes);
  if (text === null) return { as: "none" };
  if (how === "text") return { as: "text", text };
  try {
    return { as: "flow", graph: (extOf(path) === "pss" ? parsePss(text) : parseFlow(text)).flow };
  } catch (e) {
    return { as: "text", text, note: `This flow can't be drawn: ${said(e)}` };
  }
}

export function FileBody({
  path,
  read,
  editor,
  height,
  opensIn,
}: {
  path: string;
  read: ReadFile;
  editor: EditorSettings;
  /** The room under the window's head, for the flow's drawing. */
  height: number;
  /** The label of the app that can open it, where one can. */
  opensIn?: string;
}) {
  const name = path.split(/[\\/]/).pop()!;
  const [state, setState] = useState<Read>({ as: "reading" });
  const reader = useRef(read);
  reader.current = read;
  useThemeVersion();
  useEffect(() => {
    const ctl = new AbortController();
    let url: string | undefined;
    load(path, reader.current, ctl.signal).then(
      (r) => {
        if (r.as === "picture") url = r.url;
        if (ctl.signal.aborted) {
          if (url) URL.revokeObjectURL(url);
        } else setState(r);
      },
      (e: unknown) => !ctl.signal.aborted && setState({ as: "failed", why: said(e) }),
    );
    return () => {
      ctl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);

  if (state.as === "text")
    return (
      <>
        {state.note && (
          <p className="pb-preview-words" role="note">
            {state.note}
          </p>
        )}
        <div className="pb-preview-text" dir="ltr">
          <Editor
            value={state.text}
            language={languageFor(path)}
            settings={{ ...editor, wrap: wraps(path) }}
            appTheme={document.documentElement.dataset.theme === "dark" ? "dark" : "light"}
            ariaLabel={`${name}, read only`}
            readOnly
          />
        </div>
      </>
    );
  if (state.as === "flow")
    return (
      // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls: the keyboard reaches it
      <section className="pb-preview-flow" dir="ltr" tabIndex={0} aria-label={`${name}, drawn`}>
        <FlowPreview
          graph={state.graph}
          maxHeight={Math.max(160, height - 90)}
          empty={<p className="pb-preview-words">This flow has no blocks.</p>}
        />
      </section>
    );
  if (state.as === "picture")
    return (
      <div className="pb-preview-pic">
        <img src={state.url} alt={name} onError={() => setState({ as: "failed", why: "it is no picture" })} />
      </div>
    );
  if (state.as === "reading")
    return (
      <div className="pb-preview-none" role="status" aria-label="Reading the file">
        <Spinner size={20} />
      </div>
    );
  return (
    <div className="pb-preview-none">
      <Icon name={fileIconFor(name, "file").icon} size={28} />
      <b>
        {state.as === "big"
          ? "This file is too big to show here"
          : state.as === "failed"
            ? "This file can't be read"
            : "This type of file can't be shown here"}
      </b>
      {state.as === "failed" ? <span>{state.why}</span> : opensIn && <span>{opensIn} can open it.</span>}
    </div>
  );
}
