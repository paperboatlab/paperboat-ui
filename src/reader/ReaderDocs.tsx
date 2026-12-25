// What the docs site adds to the reader (stage 11.8, paperboat-ui#330; the approved mockup malachite-reader-docs-3fa5,
// option B, the reader's own bar): the guides and the version, each picked with the kit's PickKey (an item's mark, its
// name and its side note); the Unreleased banner of a next build, on the token of the line an opened example shows
// (ExampleBanner's raised surface, line and radius, its key at the right); and search across guides as one list, this
// guide's results first, then the others' grouped by guide, with the kit's scopes (All guides, This guide).
import type { ReactNode } from "react";
import { Search, type SearchItem } from "../commands/Search.tsx";
import { Key } from "../controls/Key.tsx";
import { PickKey } from "../controls/PickKey.tsx";
import { inDocsWindow } from "../help/docsWindowModel.ts";
import { AppMark } from "../icons/AppMark.tsx";
import {
  GUIDE_SCOPES,
  guideSearch,
  unreleasedOf,
  versionWords,
  type GuideHit,
  type ReaderDocs,
  type ReaderGuide,
} from "./readerModel.ts";

/** A guide's mark: its app's, or its own icon (Paperboat's when it has neither). */
export function GuideMark({ guide, size = 18 }: { guide: ReaderGuide; size?: number }) {
  return <AppMark app={guide.app ?? guide.id} icon={guide.icon} size={size} />;
}

/** The guides' PickKey, its key being what `children` draws (the reader's lockup). */
export function GuidesKey({ docs, children }: { docs: ReaderDocs; children: ReactNode }) {
  return (
    <PickKey
      plain
      label="Guides"
      group="Guides"
      value={docs.guide ?? ""}
      options={(docs.guides ?? []).map((g) => ({
        id: g.id,
        label: g.name,
        mark: <GuideMark guide={g} />,
        note: g.version,
      }))}
      more={docs.more}
      onPick={(id) => docs.onGuide?.(id)}
      className="lk pb-reader-lockup pb-reader-guides"
    >
      {children}
    </PickKey>
  );
}

/** The version key: the version read, opening the versions (next, the releases newest first, older sites). */
export function VersionKey({ docs, name }: { docs: ReaderDocs; name?: string }) {
  const versions = docs.versions ?? [];
  return (
    <PickKey
      label="Version"
      group={name ? `${name} docs` : undefined}
      value={docs.version ?? ""}
      options={versions.map((v) => ({
        id: v.id,
        label: versionWords(v),
        note: v.note ?? (v.unreleased ? "unreleased" : undefined),
        accent: v.unreleased,
      }))}
      note={versions.some((v) => v.note === "older site") ? OLDER_SITE : undefined}
      onPick={(id) => docs.onVersion?.(id)}
      className="pb-reader-version"
    />
  );
}

/** The versions menu's line under an older site (a Sphinx build still listed). */
export const OLDER_SITE = "An older site is a Sphinx build, kept until it's no longer listed.";

/** A next build's line under the bar: these docs are ahead of the release; the key goes to the released docs. */
export function UnreleasedBanner({ docs, name }: { docs: ReaderDocs; name: string }) {
  const u = unreleasedOf(docs, name);
  if (!u) return null;
  return (
    <div className="example-banner pb-reader-unreleased" role="note" aria-label="Unreleased">
      <p>
        <b>Unreleased.</b> These docs follow {u.name}'s main branch, ahead of its next release.
      </p>
      {u.released && (
        <Key size="sm" onClick={() => docs.onVersion?.(u.released!.id)}>
          <span>The released docs ({versionWords(u.released)})</span>
        </Key>
      )}
    </div>
  );
}

/** Search in the reader across guides: the kit's Search with this guide's pages and headings (`items`, matched as
 *  typed), the pages whose text holds what is typed (`inText`), and other guides' results (`others`, the site's merged
 *  search), as one list: this guide's first, then each other guide's under its mark and version. With `others`, the
 *  scopes All guides and This guide (Tab steps). Without, it is this guide's search alone. */
export function ReaderSearch({
  docs: given,
  name,
  items,
  inText,
  others,
  placeholder = `Search ${name}`,
  empty,
  onClose,
}: {
  docs?: ReaderDocs;
  /** This guide's name, in its groups' heads ("Simplicial · Pages"). */
  name: string;
  items: SearchItem[];
  inText?: (query: string) => SearchItem[];
  others?: (query: string) => GuideHit[];
  placeholder?: string;
  empty?: ReactNode;
  onClose: () => void;
}) {
  // the docs window's search says no guide's version: the docs there are the version installed (WindowReader)
  const docs = inDocsWindow() ? undefined : given;
  const guides = docs?.guides ?? [];
  const at = {
    guides,
    guide: docs?.guide,
    name,
    version:
      docs?.versions && docs.version
        ? versionWords(docs.versions.find((v) => v.id === docs.version) ?? { id: docs.version })
        : undefined,
  };
  const marked = (list: (SearchItem & { guide?: string })[]) =>
    list.map((it) => {
      const g = guides.find((x) => x.id === it.guide);
      return g ? { ...it, groupGlyph: <GuideMark guide={g} size={16} /> } : it;
    });
  return (
    <Search
      items={marked(guideSearch(items, [], at))}
      extra={(q, scope) =>
        marked(guideSearch(inText?.(q) ?? [], scope === GUIDE_SCOPES[1] || !others ? [] : others(q), at))
      }
      scopes={others ? [...GUIDE_SCOPES] : []}
      grouped
      placeholder={placeholder}
      empty={empty}
      action="open"
      onClose={onClose}
    />
  );
}
