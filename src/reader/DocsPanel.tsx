// The F1 docs panel (Malachite reader, stage 9: paperboat-ui#301; the approved mockup malachite-reader-4ed7, section 7
// B): a side panel at the window's right, its head "Docs" and the guide's name, Open in reader (a Paperboat window on
// the whole guide) and the hide key; in it the reader's page from the app's docs export without its bar (an iframe of
// the page with `?embed&bare`); at its foot the note's path and "page 9 of 17". The Docs key in the bar (F1) shows and
// hides it. Its state is appDocs' `panel` (help/docsPanelModel.ts): F1 sends it to a help id's page and heading.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Key } from "../controls/Key.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Panel } from "../layout/Panel.tsx";
import { pageFromMessage, type DocsPanelStore, type ReaderContentsFile } from "../help/docsPanelModel.ts";
import { docsFoot } from "./readerModel.ts";

/** The Docs key, in the app's bar: shows or hides the docs panel (F1 does too, where nothing with a help id has the
 *  focus); pressed while it shows. */
export function DocsKey({ panel }: { panel: DocsPanelStore }) {
  const { open } = useSyncExternalStore(panel.subscribe, panel.get);
  return (
    <button
      type="button"
      className="key pb-docs-key"
      aria-pressed={open}
      title="Docs (F1)"
      onClick={() => panel.toggle()}
    >
      <Icon name="layout-sidebar-right" />
      <span className="bar-label">Docs</span>
      <kbd>F1</kbd>
    </button>
  );
}

export function DocsPanel({
  panel,
  width = 420,
  help,
}: {
  /** appDocs' `panel`: where the docs export is and what the panel shows. */
  panel: DocsPanelStore;
  width?: number;
  /** Its help id, for F1 in its head. */
  help?: string;
}) {
  const state = useSyncExternalStore(panel.subscribe, panel.get);
  const [file, setFile] = useState<ReaderContentsFile | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    if (!state.open || file) return;
    let live = true;
    void panel.contents().then((f) => live && setFile(f));
    return () => {
      live = false;
    };
  }, [state.open, file, panel]);
  // a link followed in the frame: the reader's page says where it went, and the foot follows
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const page = pageFromMessage(e.data);
      if (page) panel.moved(page);
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [panel]);
  // the frame goes somewhere only when F1 sends it, or when the panel opens again (where it was left); a link followed
  // inside moves the foot, not the frame's address
  // biome-ignore lint/correctness/useExhaustiveDependencies: `go` and `open` send it; `at` alone is where it already is
  const src = useMemo(() => panel.url(state.at, true), [panel, state.go, state.open]);
  if (!state.open) return null;
  const guide = file?.title?.trim() || file?.contents.root.title || "";
  const foot = docsFoot(file, state.at.page);
  return (
    <Panel
      name="Docs"
      side="right"
      width={width}
      help={help}
      className="pb-docs-panel"
      count={guide || undefined}
      onHidden={(hidden) => hidden && panel.hide()}
      tools={
        <Key
          size="sm"
          icon="link-external"
          onClick={() => void window.open(panel.url(state.at, false), "Malachite reader")}
        >
          Open in reader
        </Key>
      }
    >
      <iframe ref={frame} className="pb-docs-frame" title={guide ? `Docs: ${guide}` : "Docs"} src={src} />
      <div className="pb-reader-foot pb-docs-foot">
        <span>{foot.path}</span>
        <span>{foot.place}</span>
      </div>
    </Panel>
  );
}
