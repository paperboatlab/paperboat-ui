// The reader's bar (the approved mockup malachite-reader-4ed7, section 2): its lockup, then at the right end Search and
// the Contents key, then the window keys. By default the lockup is Malachite's mark and "Malachite reader" (Malachite
// semibold, "reader" regular in muted ink, both in Funnel Display as every app's wordmark), with the hub's name in a
// read-only well beside it, after the hub glyph (HubMark, as in every app's workspace well); a hub that
// names itself (`.paperboat/reader.toml`'s `title` and `icon`, or an embed's attributes) takes the lockup's place, its
// icon and its title in Funnel Display, and the well goes, as it would only say the name again. Nothing on it edits.
// In a narrow window the kit's bar fit folds it: the well first, then the keys to their icons (useBarFit).
// On the docs site (`docs`, paperboat-ui#330) the lockup is the guides' key and the version key follows it. A hub's own
// links (`links`) are keys of an icon each after Contents, at any width.
import type { ReactNode } from "react";
import { describe } from "../commands/keys.ts";
import { HubMark } from "../hub/Hub.tsx";
import { AppMark } from "../icons/AppMark.tsx";
import { Icon } from "../icons/Icon.tsx";
import { WindowKeys } from "../layout/WindowKeys.tsx";
import { useBarFit } from "../menus/barFit.ts";
import { GuidesKey, VersionKey } from "./ReaderDocs.tsx";
import { guideName, lockupOf, type ReaderDocs, type ReaderLink, readerLinks } from "./readerModel.ts";

/** The lockup alone: the mark and the name, and the well with the hub's name when it is the default. With guides
 *  (`docs`, the docs site), the mark and the name are the guides' key, opening the guides. */
export function ReaderLockup({
  hub,
  title,
  icon,
  docs,
}: {
  hub: string;
  title?: string;
  icon?: string;
  docs?: ReaderDocs;
}) {
  const l = lockupOf({ hub, title, icon });
  const inner =
    l.kind === "own" ? (
      <>
        {l.icon ? (
          <img className="pb-reader-icon" src={l.icon} alt="" width={26} height={26} />
        ) : (
          <AppMark app="malachite" size={26} />
        )}
        <span className="wm pb-reader-title">{l.title}</span>
      </>
    ) : (
      <>
        <AppMark app="malachite" size={26} />
        <span className="wm">
          Malachite<small>reader</small>
        </span>
      </>
    );
  const lockup =
    docs?.guides?.length && docs.onGuide ? (
      <GuidesKey docs={docs}>{inner}</GuidesKey>
    ) : (
      <span className="lk pb-reader-lockup">{inner}</span>
    );
  if (l.kind === "own") return lockup;
  return (
    <>
      {lockup}
      <span className="ws-well-wrap" data-bar-fold="1">
        <span className="ws-well" aria-disabled="true" title={`${l.hub} (read only)`}>
          <HubMark />
          <span className="nm">{l.hub}</span>
        </span>
      </span>
    </>
  );
}

/** The bar's Search key (Ctrl K). */
export function SearchKey({ onSearch }: { onSearch: () => void }) {
  return (
    <button type="button" className="key pb-reader-search" title={`Search (${describe("Ctrl K")})`} onClick={onSearch}>
      <Icon name="search" />
      <span className="bar-label">Search</span>
      <kbd>{describe("Ctrl K")}</kbd>
    </button>
  );
}

/** The bar's Contents key (Ctrl B), pressed while the contents show. */
export function ContentsKey({ shown, onClick }: { shown: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="key pb-reader-contents-key"
      aria-pressed={shown}
      title={`Contents (${describe("Ctrl B")})`}
      onClick={onClick}
    >
      <Icon name="layout-sidebar-left" />
      <span className="bar-label">Contents</span>
    </button>
  );
}

export function ReaderBar({
  hub,
  title,
  icon,
  contentsShown,
  onContents,
  onSearch,
  windowKeys = true,
  docs,
  links,
  children,
}: {
  /** The hub's name (the guide's), in the well beside the default lockup. */
  hub: string;
  /** The hub's own title and icon (a URL), in place of the lockup; an empty title is the default. */
  title?: string;
  icon?: string;
  /** Whether the contents are shown (docked, or laid over the page): the Contents key is pressed. */
  contentsShown: boolean;
  /** The Contents key (Ctrl B): show or hide the contents. */
  onContents: () => void;
  /** Search (Ctrl K); left out, there is no Search key. */
  onSearch?: () => void;
  /** false: no window keys (an embed). */
  windowKeys?: boolean;
  /** The docs site's guides (the lockup opens them) and versions (the version key after the lockup). */
  docs?: ReaderDocs;
  /** The hub's own links (reader.toml, three at most), after Contents: another site opens in a new tab. */
  links?: readonly ReaderLink[];
  /** More keys at the right end, before the window keys. */
  children?: ReactNode;
}) {
  const fit = useBarFit();
  return (
    <header ref={fit} className="bar pb-reader-bar">
      <ReaderLockup hub={hub} title={title} icon={icon} docs={docs} />
      {!!docs?.versions?.length && <VersionKey docs={docs} name={guideName(docs, title?.trim() || hub)} />}
      <span className="bend">
        {onSearch && <SearchKey onSearch={onSearch} />}
        <ContentsKey shown={contentsShown} onClick={onContents} />
        {readerLinks(links).map((l) => (
          <a
            key={l.url}
            className="key pb-reader-link"
            href={l.url}
            title={l.title}
            aria-label={l.title}
            {...(/^mailto:/i.test(l.url) ? {} : { target: "_blank", rel: "noreferrer" })}
          >
            <Icon name={l.icon} />
          </a>
        ))}
        {children}
        {windowKeys && <WindowKeys />}
      </span>
    </header>
  );
}
