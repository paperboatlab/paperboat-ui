// A pick among a few named things, each with its mark and a side note (paperboat-ui#330; the approved mockup
// malachite-reader-docs-3fa5): a key that shows the one chosen and a chevron, opening the kit's Menu with the choice
// checked, each item its mark, its name and its note at the right (a guide and its version, a version and
// "unreleased"). The reader's bar picks the guide and the version with it; any other choice of this kind can too.
// Where Select picks a value in a form (a well), PickKey moves somewhere (a key in a bar). It is MenuKey underneath: the
// menu floats out under the key, Esc closes it, ↑ ↓ move, and opened from the keyboard the focus goes to the first item.
import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { MenuKey, type MenuEntry } from "../menus/Menu.tsx";

export type PickOption = {
  id: string;
  label: string;
  /** Before the label: an app's or a guide's mark. */
  mark?: ReactNode;
  /** At the right: a version, "newest", "unreleased". */
  note?: string;
  /** The note in the accent's text. */
  accent?: boolean;
};

export function PickKey({
  label,
  value,
  options,
  onPick,
  group,
  note,
  more = [],
  plain,
  className = "",
  title,
  children,
}: {
  /** What it picks (the menu's name, the key's title). */
  label: string;
  /** The chosen option's id. */
  value: string;
  options: readonly PickOption[];
  onPick: (id: string) => void;
  /** A group's name over the options ("Simplicial docs"). */
  group?: string;
  /** A muted line under the options, after a rule: what a note means. */
  note?: string;
  /** Entries under the options, after a rule (a link out: paperboatlab.org). */
  more?: MenuEntry[];
  /** No key's border or fill: the key is what it shows (the reader's lockup). */
  plain?: boolean;
  className?: string;
  title?: string;
  /** What the key shows; by default the chosen option's mark and label. The chevron follows. */
  children?: ReactNode;
}) {
  const chosen = options.find((o) => o.id === value);
  const items: MenuEntry[] = [
    ...(group ? [{ group }] : []),
    ...options.map((o) => ({
      id: o.id,
      label: o.label,
      mark: o.mark,
      meta: o.note,
      accent: o.accent,
      checked: o.id === value,
      run: () => {
        if (o.id !== value) onPick(o.id);
      },
    })),
    ...(note || more.length ? ["-" as const] : []),
    ...(note ? [{ note }] : []),
    ...more,
  ];
  return (
    <MenuKey
      plain
      menu={label}
      items={items}
      align="start"
      className={`pick-key${plain ? " plain" : " key"}${className ? ` ${className}` : ""}`}
      title={title ?? label}
      menuClassName="pick-menu"
    >
      {children ?? (
        <>
          {chosen?.mark}
          <span className="pick-label">{chosen?.label ?? value}</span>
        </>
      )}
      <Icon name="chevron-down" className="pick-chev" />
    </MenuKey>
  );
}
