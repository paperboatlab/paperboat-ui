// The reader's frame (the approved mockup malachite-reader-4ed7, sections 1, 3 and 5): a hub read as a book. The bar
// (ReaderBar), then a row: the contents at the left (a side Panel: ReaderContents), the page in the bay (ReaderPage),
// On this page at the right. The app gives the data (the contents, the page shown, its note rendered, its headings)
// and does the going; the kit lays it out and keeps it read-only.
//
// The narrow fit (the kit's usePanelFit, the note keeping Malachite's 360 px): where the contents and the note don't
// fit side by side, the contents fold to their slim bar; a click on it, the Contents key or Ctrl B lays them over the
// page, and choosing a page there (or Esc, a click on the page, Ctrl B again) folds them again. On this page goes
// first, when the window has no room for it beside the open contents. Hidden by the user (its hide key, Ctrl B), the
// contents stay a slim bar at any width.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Panel } from "../layout/Panel.tsx";
import { usePanelFit } from "../layout/panelFit.ts";
import { OnThisPage, useActiveHeading, type ReaderHeading } from "./OnThisPage.tsx";
import { ReaderBar } from "./ReaderBar.tsx";
import { ReaderContents } from "./ReaderContents.tsx";
import { UnreleasedBanner } from "./ReaderDocs.tsx";
import { ReaderPage } from "./ReaderPage.tsx";
import { WindowReader } from "./WindowReader.tsx";
import {
  countWords,
  normalizeReaderMargin,
  outlineFits,
  placeOf,
  readerMarginStyle,
  READER_FIXED,
  READER_WIDTHS,
  versionOf,
  versionWords,
  type ReaderAccent,
  type ReaderContents as Contents,
  type ReaderDocs,
  type ReaderLink,
  type ReaderMargin,
} from "./readerModel.ts";
import { commandKey } from "../commands/keys.ts";
import { inDocsWindow } from "../help/docsWindowModel.ts";
import { readStored, writeStored } from "../settings/storage.ts";

const isHidden = (v: unknown): v is "shown" | "hidden" => v === "shown" || v === "hidden";

export type ReaderProps = {
  /** The contents: the start note and its chapters, and the Other pages (none when the hub hides them). */
  contents: Contents;
  /** The page shown (its id). */
  current: string;
  /** Go to a page (a row of the contents, previous or next, a crumb): the app loads it and passes it back as `current`. */
  onGo: (id: string) => void;
  /** The hub's name, in the default bar's well. */
  hub: string;
  /** The hub's own title and icon, in place of "Malachite reader" (reader.toml, an embed's attributes). */
  title?: string;
  icon?: string;
  /** The page's headings, for On this page; give the same array while the page is the same. */
  headings?: readonly ReaderHeading[];
  /** Search (Ctrl K), the app's; left out, no Search key. */
  onSearch?: () => void;
  /** false: no window keys (an embed). */
  windowKeys?: boolean;
  /** Where Ctrl B is heard: the whole window, or only while the focus is in the reader ("frame": an element on another
   *  site's page, where two readers may sit side by side and the page has keys of its own). */
  keysOn?: "window" | "frame";
  /** The start note's row in the contents ("Introduction"). */
  intro?: string;
  /** The window's width; measured when left out (tests and stories pass one). */
  width?: number;
  /** The page's help id (malachite.page.reader). */
  help?: string;
  /** The docs site (paperboat-ui#330): the guides and the version in the bar, the Unreleased banner on a next build,
   *  the version in the foot. */
  docs?: ReaderDocs;
  /** The hub's own links in the bar (reader.toml `[[links]]`), an icon each. */
  links?: readonly ReaderLink[];
  /** The reader in another of the kit's accents than the page's (reader.toml `accent`); left out, the page's. What the
   *  app draws beside the reader (Search, a menu) keeps the page's, unless the page has `data-accent` itself. */
  accent?: ReaderAccent;
  /** The note column's margin (paperboat-ui#348): "zen", "normal" (the default) or "fill". */
  margin?: ReaderMargin;
  /** Whether a page opens with On this page shown (the default) or hidden (reader.toml `on_this_page`): hidden, it is
   *  its slim bar at the right, the reader's own hide and show key. The viewer's choice (`outlineStore`) wins. */
  outline?: "shown" | "hidden";
  /** Where the viewer's choice of showing or hiding On this page is kept in the browser (a localStorage key); left
   *  out, it is for this visit only. The choice, once made, wins over `outline`, on every page. */
  outlineStore?: string;
  /** The note, as the app renders it. */
  children?: ReactNode;
};

/** The reader: the hub read as a book. In the docs window's frame it is the window's form of it (WindowReader): an app's
 *  docs export is drawn with this component, so it needs nothing of its own for the window. */
export function Reader(props: ReaderProps) {
  return inDocsWindow() ? <WindowReader {...props} /> : <FrameReader {...props} />;
}

function FrameReader({
  contents,
  current,
  onGo,
  hub,
  title,
  icon,
  headings = [],
  onSearch,
  windowKeys = true,
  keysOn = "window",
  intro,
  width,
  help,
  docs,
  links,
  accent,
  margin = "normal",
  outline: outlineDefault = "shown",
  outlineStore,
  children,
}: ReaderProps) {
  const [hidden, setHidden] = useState<Record<string, boolean>>({ contents: false });
  const [measured, setMeasured] = useState(() => (typeof window === "undefined" ? 1280 : window.innerWidth));
  useEffect(() => {
    if (width !== undefined) return;
    const on = () => setMeasured(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [width]);
  const w = width ?? measured;
  const [outlineHidden, setOutlineHidden] = useState(() => {
    const kept = outlineStore ? readStored(outlineStore, isHidden) : undefined;
    return (kept ?? outlineDefault) === "hidden";
  });
  const hideOutline = useCallback(
    (hide: boolean) => {
      setOutlineHidden(hide);
      if (outlineStore) writeStored(outlineStore, hide ? "hidden" : "shown");
    },
    [outlineStore],
  );
  const fit = usePanelFit({
    hidden,
    onHidden: setHidden,
    panels: { contents: READER_WIDTHS.contents },
    main: READER_WIDTHS.main,
    fixed: READER_FIXED,
    width: w,
  });
  const contentsShown = fit.shown("contents");
  const outline = outlineFits(w) && headings.length > 0;

  // choosing a page while the contents lie over the note folds them again
  const latest = useRef({ fit, onGo });
  latest.current = { fit, onGo };
  const go = useCallback((id: string) => {
    const { fit, onGo } = latest.current;
    if (fit.overlay === "contents") fit.fold("contents");
    onGo(id);
  }, []);

  // Ctrl B (Cmd B on macOS): the contents, the kit's left panel key
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!commandKey(e) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "b" || e.defaultPrevented) return;
      e.preventDefault();
      latest.current.fit.toggle("contents");
    };
    const on: Pick<HTMLElement, "addEventListener" | "removeEventListener"> | null =
      keysOn === "frame" ? frame.current : window;
    on?.addEventListener("keydown", key as EventListener);
    return () => on?.removeEventListener("keydown", key as EventListener);
  }, [keysOn]);

  // a new page opens at its top
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.scrollTo?.({ top: 0 });
  }, [current]);
  const active = useActiveHeading(body, headings);
  const pick = (id: string) =>
    body.current?.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView({ block: "start", behavior: "smooth" });

  const place = placeOf(contents, current);
  const shown = versionOf(docs);
  const banner = !!shown?.unreleased;
  return (
    <div
      ref={frame}
      className={`win frame pb-reader${banner ? " has-banner" : ""}`}
      data-help={help}
      data-accent={accent}
      style={readerMarginStyle(normalizeReaderMargin(margin)) as CSSProperties}
    >
      <ReaderBar
        hub={hub}
        title={title}
        icon={icon}
        contentsShown={contentsShown}
        onContents={() => fit.toggle("contents")}
        onSearch={onSearch}
        windowKeys={windowKeys}
        docs={docs}
        links={links}
      />
      {banner && docs && <UnreleasedBanner docs={docs} name={title?.trim() || hub} />}
      <div className="pb-reader-row">
        <Panel
          name="Contents"
          side="left"
          width={READER_WIDTHS.contents}
          count={countWords(place.count)}
          className="pb-reader-contents"
          {...fit.panel("contents")}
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
          >
            {children}
          </ReaderPage>
        </div>
        {outline && (
          <Panel
            name="On this page"
            side="right"
            width={READER_WIDTHS.outline}
            className="pb-reader-onpage"
            icon="outline"
            tools={<Icon name="outline" />}
            hidden={outlineHidden}
            onHidden={hideOutline}
          >
            <OnThisPage headings={headings} active={active} onPick={pick} />
          </Panel>
        )}
      </div>
    </div>
  );
}
