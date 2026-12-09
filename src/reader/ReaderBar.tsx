// The reader's bar (the approved mockup malachite-reader-4ed7, section 2): its lockup, then at the right end Search and
// the Contents key, then the window keys. By default the lockup is Malachite's mark and "Malachite reader" (Malachite
// semibold, "reader" regular in muted ink, both in Funnel Display as every app's wordmark), with the hub's name in a
// read-only well beside it, after Malachite's mark as a hub (HubMark, as in every app's workspace well); a hub that
// names itself (`.malachite/reader.toml`'s `title` and `icon`, or an embed's attributes) takes the lockup's place, its
// icon and its title in Funnel Display, and the well goes, as it would only say the name again. Nothing on it edits.
// In a narrow window the kit's bar fit folds it: the well first, then the keys to their icons (useBarFit).
import type { ReactNode } from "react";
import { HubMark } from "../hub/Hub.tsx";
import { AppMark } from "../icons/AppMark.tsx";
import { Icon } from "../icons/Icon.tsx";
import { WindowKeys } from "../layout/WindowKeys.tsx";
import { useBarFit } from "../menus/barFit.ts";
import { lockupOf } from "./readerModel.ts";

/** The lockup alone: the mark and the name, and the well with the hub's name when it is the default. */
export function ReaderLockup({ hub, title, icon }: { hub: string; title?: string; icon?: string }) {
  const l = lockupOf({ hub, title, icon });
  if (l.kind === "own")
    return (
      <span className="lk pb-reader-lockup">
        {l.icon ? (
          <img className="pb-reader-icon" src={l.icon} alt="" width={26} height={26} />
        ) : (
          <AppMark app="malachite" size={26} />
        )}
        <span className="wm pb-reader-title">{l.title}</span>
      </span>
    );
  return (
    <>
      <span className="lk pb-reader-lockup">
        <AppMark app="malachite" size={26} />
        <span className="wm">
          Malachite<small>reader</small>
        </span>
      </span>
      <span className="ws-well-wrap" data-bar-fold="1">
        <span className="ws-well" aria-disabled="true" title={`${l.hub} (read only)`}>
          <HubMark />
          <span className="nm">{l.hub}</span>
        </span>
      </span>
    </>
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
  /** false: no window keys (an embed, F1's panel). */
  windowKeys?: boolean;
  /** More keys at the right end, before the window keys. */
  children?: ReactNode;
}) {
  const fit = useBarFit();
  return (
    <header ref={fit} className="bar pb-reader-bar">
      <ReaderLockup hub={hub} title={title} icon={icon} />
      <span className="bend">
        {onSearch && (
          <button type="button" className="key pb-reader-search" title="Search (Ctrl K)" onClick={onSearch}>
            <Icon name="search" />
            <span className="bar-label">Search</span>
            <kbd>Ctrl K</kbd>
          </button>
        )}
        <button
          type="button"
          className="key pb-reader-contents-key"
          aria-pressed={contentsShown}
          title="Contents (Ctrl B)"
          onClick={onContents}
        >
          <Icon name="layout-sidebar-left" />
          <span className="bar-label">Contents</span>
        </button>
        {children}
        {windowKeys && <WindowKeys />}
      </span>
    </header>
  );
}
