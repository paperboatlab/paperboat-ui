// Toolkits as every app shows them (the Launcher's Toolkits page, Simplicial's block library): a list of them with
// their install state, one toolkit's head (its version, repository, licence, kind), its cards (About, Blocks, the
// README). What a toolkit's keys do is the app's: the Launcher installs, Simplicial opens its Toolkits….
import { Fragment, useMemo, type KeyboardEvent, type ReactNode } from "react";
import { sanitizeHtml } from "../help/Help.tsx";
import { Icon } from "../icons/Icon.tsx";
import type { IconName } from "../icons/iconSet.ts";
import { Pill, Tag } from "../controls/Pill.tsx";
import { shortRepo, toolkitGroups, toolkitState, type Toolkit } from "./toolkitsModel.ts";

/** The toolkit's mark: a registered icon (the open box by default) in a tile, dashed while it isn't installed; `art`, the
 *  toolkit's own icon, in its place when it has one. `big` in a head. */
export function ToolkitMark({
  installed = true,
  big,
  icon = "extensions",
  art,
}: {
  installed?: boolean;
  big?: boolean;
  icon?: IconName;
  art?: ReactNode;
}) {
  return (
    <span
      className={`item-mark${big ? " big" : ""}${installed ? "" : " absent"}${art ? " art" : ""}`}
      aria-hidden="true"
    >
      {art ?? <Icon name={icon} size={big ? 22 : undefined} />}
    </span>
  );
}

/** Installed (quiet), available (plain), or the work going on (working). */
export function ToolkitPill({ toolkit }: { toolkit: Pick<Toolkit, "installed" | "busy"> }) {
  return <Pill state={toolkit.busy ? "working" : toolkit.installed ? "idle" : "plain"} label={toolkitState(toolkit)} />;
}

/** One toolkit in a list: its mark, name, what it is (`sub`, else its kind) and, at the end, its pill (or `end`).
 *  `dense`: one line, `sub` at the end (a dialog's list). */
export function ToolkitRow({
  toolkit,
  selected,
  onSelect,
  sub,
  end,
  icon,
  title,
  dense,
}: {
  toolkit: Toolkit;
  selected?: boolean;
  onSelect?: () => void;
  sub?: ReactNode;
  /** In place of the pill; `null` for nothing. */
  end?: ReactNode;
  icon?: IconName;
  title?: string;
  dense?: boolean;
}) {
  const what = sub ?? toolkit.kind;
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    onSelect?.();
  };
  return (
    <div
      className={`item-row tk-row${dense ? " dense" : ""}${toolkit.installed ? "" : " absent"}`}
      role="option"
      aria-selected={!!selected}
      tabIndex={0}
      title={title}
      data-toolkit={toolkit.name}
      onClick={onSelect}
      onKeyDown={onKey}
    >
      <ToolkitMark installed={toolkit.installed} icon={icon} art={toolkit.art} />
      <span className="item-row-name">
        <b>{toolkit.name}</b>
        {what !== undefined && what !== null && what !== "" && <small>{what}</small>}
      </span>
      {end === undefined ? <ToolkitPill toolkit={toolkit} /> : (end ?? (dense ? null : <span />))}
    </div>
  );
}

/** The toolkits, under their groups' headings (Toolkit.group). `sub` and `end` fill a row as ToolkitRow's do; `before`
 *  goes first (an "every toolkit" row, say). */
export function ToolkitList<T extends Toolkit>({
  toolkits,
  selected,
  onSelect,
  label = "Toolkits",
  sub,
  end,
  icon,
  before,
  dense,
}: {
  toolkits: T[];
  /** The name of the one picked. */
  selected?: string;
  onSelect: (t: T) => void;
  label?: string;
  sub?: (t: T) => ReactNode;
  end?: (t: T) => ReactNode;
  icon?: (t: T) => IconName | undefined;
  before?: ReactNode;
  /** One line a row (ToolkitRow's `dense`). */
  dense?: boolean;
}) {
  const row = (t: T) => (
    <ToolkitRow
      key={t.name}
      toolkit={t}
      selected={t.name === selected}
      onSelect={() => onSelect(t)}
      sub={sub?.(t)}
      end={end?.(t)}
      icon={icon?.(t)}
      dense={dense}
    />
  );
  return (
    <div className="item-list tk-list" role="listbox" aria-label={label}>
      {before}
      {toolkitGroups(toolkits).map((run, i) =>
        run.group ? (
          <div key={`${run.group}-${i}`} role="group" aria-label={run.group}>
            <div className="item-group">{run.group}</div>
            {run.toolkits.map(row)}
          </div>
        ) : (
          <Fragment key={i}>{run.toolkits.map(row)}</Fragment>
        ),
      )}
    </div>
  );
}

/** One toolkit's head: its big mark, name and version, its tags (repository, licence, kind, then `tags`) and the
 *  app's keys at the end (`actions`). `flush`: no padding at the sides, in a page that pads its own. */
export function ToolkitHead({
  toolkit,
  tags,
  actions,
  flush,
}: {
  toolkit: Toolkit;
  tags?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
}) {
  return (
    <div className={`detail-head tk-head${flush ? " flush" : ""}`}>
      <ToolkitMark big art={toolkit.art} />
      <div className="detail-head-text">
        <div className="detail-name tk-name">
          {toolkit.name}
          {toolkit.version && <small>{toolkit.version}</small>}
        </div>
        <div className="detail-tags">
          {toolkit.repo && <Tag>{shortRepo(toolkit.repo)}</Tag>}
          {toolkit.licence && <Tag>{toolkit.licence}</Tag>}
          {toolkit.kind && <Tag>{toolkit.kind}</Tag>}
          {tags}
        </div>
      </div>
      {actions && <span className="detail-end">{actions}</span>}
    </div>
  );
}

/** A card under the head: a title with its count and keys, a line of text (`text`; `failed` in the danger's words), the
 *  rest (`children`), and a foot in small print. */
export function ToolkitCard({
  title,
  count,
  actions,
  text,
  failed,
  foot,
  children,
  label,
}: {
  title?: ReactNode;
  count?: ReactNode;
  actions?: ReactNode;
  text?: ReactNode;
  failed?: boolean;
  foot?: ReactNode;
  children?: ReactNode;
  label?: string;
}) {
  return (
    <section className="detail-card tk-card" aria-label={label ?? (typeof title === "string" ? title : undefined)}>
      {title !== undefined && (
        <div className="detail-card-head">
          <b>{title}</b>
          {count !== undefined && <span className="detail-count">{count}</span>}
          {actions && <span className="detail-end">{actions}</span>}
        </div>
      )}
      {text !== undefined && <p className={`detail-text${failed ? " failed" : ""}`}>{text}</p>}
      {children}
      {foot && <div className="detail-card-foot">{foot}</div>}
    </section>
  );
}

/** The block types a toolkit adds, as names. */
export function ToolkitBlocks({ blocks }: { blocks: string[] }) {
  return (
    <div className="tk-blocks">
      {blocks.map((b) => (
        <code key={b}>{b}</code>
      ))}
    </div>
  );
}

/** GitHub's rendered README (`base`: the file on GitHub), made to sit in a page: links resolved against the file,
 *  images against its raw copy, the heading anchors gone, inert. Needs a DOM (DOMParser). */
export function readmeHtml(html: string, base: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("a.anchor, svg.octicon").forEach((e) => e.remove());
  doc.querySelectorAll("[href]").forEach((e) => e.setAttribute("href", new URL(e.getAttribute("href")!, base).href));
  doc
    .querySelectorAll("[src]")
    .forEach((e) => e.setAttribute("src", new URL(e.getAttribute("src")!, base.replace("/blob/", "/raw/")).href));
  return sanitizeHtml(doc.body.innerHTML);
}

/** The toolkit's README as GitHub renders it (`html`), from the file at `base`. */
export function ToolkitReadme({ html, base }: { html: string; base: string }) {
  const inert = useMemo(() => readmeHtml(html, base), [html, base]);
  return <div className="tk-readme" dangerouslySetInnerHTML={{ __html: inert }} />;
}
