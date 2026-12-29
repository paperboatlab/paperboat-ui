// The reader as the docs window shows it (paperboat-ui#380): a help window, not a second app. One bar, which the window
// is moved by: the mark and the guide's name, Search, On this page (where the window is wide enough for it), Contents
// and ×. No guides, versions, links or window keys: these are the docs of the version installed. The contents and On
// this page are folded away and open over the page, which has the whole width. The page says no "read only" and no "page
// 9 of 17"; its foot says the note's path and the version.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { RemoveKey } from "../controls/Key.tsx";
import { commandKey } from "../commands/keys.ts";
import { dialogOpen } from "../dialogs/modal.ts";
import { DOCS_BAR, DOCS_CLOSE } from "../help/docsWindowModel.ts";
import { Icon } from "../icons/Icon.tsx";
import { Panel } from "../layout/Panel.tsx";
import { useWindowWidth } from "../layout/panelFit.ts";
import { useBarFit } from "../menus/barFit.ts";
import { OnThisPage, useActiveHeading } from "./OnThisPage.tsx";
import type { ReaderProps } from "./Reader.tsx";
import { ContentsKey, ReaderLockup, SearchKey } from "./ReaderBar.tsx";
import { ReaderContents } from "./ReaderContents.tsx";
import { ReaderPage } from "./ReaderPage.tsx";
import {
  countWords,
  normalizeReaderMargin,
  outlineFits,
  placeOf,
  readerMarginStyle,
  READER_WIDTHS,
  versionOf,
  versionWords,
} from "./readerModel.ts";
import { composing } from "../controls/composing.ts";

/** The window around the frame is told: it draws no head over a reader that has its own bar, and × closes it. */
const tell = (type: string) => window.parent.postMessage({ type }, "*");

export function WindowReader({
  contents,
  current,
  onGo,
  hub,
  title,
  icon,
  headings = [],
  onSearch,
  keysOn = "window",
  intro,
  width,
  help,
  docs,
  accent,
  margin = "normal",
  children,
}: ReaderProps) {
  const [over, setOver] = useState<"contents" | "onpage" | null>(null);
  const measured = useWindowWidth();
  const onPage = outlineFits(width ?? measured) && headings.length > 0;
  const bar = useBarFit();
  useEffect(() => tell(DOCS_BAR), []);

  // Ctrl B (Cmd B on macOS): the contents
  const frame = useRef<HTMLDivElement>(null);
  // the page is all reader: reader.css makes every scroll bar on it thin
  useLayoutEffect(() => {
    const root = frame.current!.ownerDocument.documentElement;
    root.classList.add("pb-reading-window");
    return () => root.classList.remove("pb-reading-window");
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!commandKey(e) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "b" || e.defaultPrevented) return;
      e.preventDefault();
      setOver((o) => (o === "contents" ? null : "contents"));
    };
    const on: Pick<HTMLElement, "addEventListener" | "removeEventListener"> | null =
      keysOn === "frame" ? frame.current : window;
    on?.addEventListener("keydown", key as EventListener);
    return () => on?.removeEventListener("keydown", key as EventListener);
  }, [keysOn]);
  // Esc folds what is open over the page, before the window hears it (search over it goes first)
  useEffect(() => {
    if (!over) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || composing(e) || e.defaultPrevented || dialogOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      setOver(null);
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [over]);

  const latest = useRef(onGo);
  latest.current = onGo;
  const go = useCallback((id: string) => {
    setOver(null);
    latest.current(id);
  }, []);
  // a new page opens at its top
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.scrollTo?.({ top: 0 });
  }, [current]);
  const active = useActiveHeading(body, headings);
  const pick = (id: string) => {
    setOver(null);
    body.current?.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const place = placeOf(contents, current);
  const shown = versionOf(docs);
  return (
    <div
      ref={frame}
      className="win frame pb-reader pb-reader-window"
      data-help={help}
      data-accent={accent}
      style={readerMarginStyle(normalizeReaderMargin(margin)) as CSSProperties}
    >
      <header ref={bar} className="bar pb-reader-bar">
        {/* the window takes the arrow keys here (DocsWindow) */}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move the window from here */}
        <span className="pb-reader-move" tabIndex={0} data-window-move title="Drag or use the arrow keys to move">
          <ReaderLockup hub={hub} title={title} icon={icon} />
        </span>
        <span className="bend">
          {onSearch && <SearchKey onSearch={onSearch} />}
          {onPage && (
            <button
              type="button"
              className="key"
              aria-pressed={over === "onpage"}
              title="On this page"
              onClick={() => setOver(over === "onpage" ? null : "onpage")}
            >
              <Icon name="outline" />
              <span className="bar-label">On this page</span>
            </button>
          )}
          <ContentsKey shown={over === "contents"} onClick={() => setOver(over === "contents" ? null : "contents")} />
          <RemoveKey label="Close the docs (Esc)" onClick={() => tell(DOCS_CLOSE)} />
        </span>
      </header>
      <div className="pb-reader-row">
        <Panel
          name="Contents"
          side="left"
          width={READER_WIDTHS.contents}
          count={countWords(place.count)}
          className="pb-reader-contents"
          hidden
          overlay={over === "contents"}
          onHidden={() => setOver(null)}
        >
          <ReaderContents contents={contents} current={current} onGo={go} intro={intro} />
        </Panel>
        <div className="bay">
          <ReaderPage
            crumbs={place.crumbs}
            path={place.page?.path}
            at={place.at}
            count={place.count}
            prev={place.prev}
            next={place.next}
            onGo={go}
            bodyRef={body}
            version={shown ? versionWords(shown) : undefined}
            plain
          >
            {children}
          </ReaderPage>
        </div>
        {onPage && (
          <Panel
            name="On this page"
            side="right"
            width={READER_WIDTHS.outline}
            className="pb-reader-onpage"
            tools={<Icon name="outline" />}
            hidden
            overlay={over === "onpage"}
            onHidden={() => setOver(null)}
          >
            <OnThisPage headings={headings} active={active} onPick={pick} />
          </Panel>
        )}
      </div>
    </div>
  );
}
