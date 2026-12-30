// A toolkit's blocks as cards (Simplicial's block library; the Launcher's names are ToolkitBlocks): the search over
// them, a section per toolkit, a grid of cards. A card says the block's name, kind, what it does and its ports, with
// its plate (the app draws it). What a card does (add, drag onto a canvas) is the app's, through its props.
import type { HTMLAttributes, KeyboardEvent, ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Tag } from "../controls/Pill.tsx";

/** One block: `plate` its picture, then its name, kind, what it does, its ports and a note at the end (how many a flow
 *  has). Every other prop (onClick, draggable, onDragStart, data-…) goes to the card. */
export function BlockCard({
  name,
  kind,
  description,
  ports,
  portsTitle,
  note,
  plate,
  selected,
  className = "",
  ...rest
}: {
  name: string;
  kind?: string;
  description?: string;
  /** "u → y". */
  ports?: string;
  portsTitle?: string;
  note?: ReactNode;
  plate?: ReactNode;
  selected?: boolean;
} & Omit<HTMLAttributes<HTMLDivElement>, "children">) {
  return (
    <div role="option" aria-selected={!!selected} className={`tk-block${className ? ` ${className}` : ""}`} {...rest}>
      {plate !== undefined && (
        <span className="tk-plate" aria-hidden="true">
          {plate}
        </span>
      )}
      <div className="tk-block-text">
        <div className="tk-block-name">
          <b>{name}</b>
          {kind && <Tag>{kind}</Tag>}
        </div>
        {description && <p>{description}</p>}
        {(ports || note) && (
          <div className="tk-ports">
            {ports && <code title={portsTitle}>{ports}</code>}
            {note && <small>{note}</small>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Cards in a grid, as many across as fit. */
export function BlockGrid({ children }: { children: ReactNode }) {
  return <div className="tk-grid">{children}</div>;
}

/** A toolkit's cards under its name (`title`; none: the cards alone) and its count. */
export function BlockSection({
  title,
  count,
  children,
}: {
  title?: ReactNode;
  count?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="tk-section" aria-label={typeof title === "string" ? title : undefined}>
      {title !== undefined && (
        <h3 className="tk-section-head">
          <span className="group-label">{title}</span>
          {count !== undefined && <small>{count}</small>}
        </h3>
      )}
      <BlockGrid>{children}</BlockGrid>
    </section>
  );
}

/** The search over the blocks: the field with its glass, and how many match (`count`) while there is a query. */
export function BlockSearch({
  value,
  onChange,
  count,
  placeholder = "Search blocks",
  label = "Search blocks",
  autoFocus,
  onKeyDown,
}: {
  value: string;
  onChange: (value: string) => void;
  count?: number;
  placeholder?: string;
  label?: string;
  autoFocus?: boolean;
  /** The keys pressed in the field: arrows that move among the cards. */
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <label className="tk-search">
      <Icon name="search" />
      <input
        autoFocus={autoFocus}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {value && count !== undefined && (
        <small>
          {count} {count === 1 ? "match" : "matches"}
        </small>
      )}
    </label>
  );
}
