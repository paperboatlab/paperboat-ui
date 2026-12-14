// The Files head, drawn (paperboat-ui#381): a key each for New file and New folder, then ⋯ with the rest (`filesHead`
// sorts them). Every key is one size and one shape. A filter that is on puts a mark on ⋯ and a chip under the head
// that clears it, so a filtered tree never looks complete. FilesPanel is a kit Panel with this head; FileRail and the
// hub's flyout use FilesHeadKeys and FilesChip the same way.
import type { ComponentProps, ReactNode } from "react";
import { Key, RemoveKey } from "../controls/Key.tsx";
import { Panel } from "../layout/Panel.tsx";
import { MenuKey, type MenuEntry } from "../menus/Menu.tsx";
import { filesHead, type FilesFilter } from "./filesHead.ts";

/** What an app declares of its Files head. */
export type FilesHeadProps = {
  /** The app's actions. New file and New folder (`id` "new-file", "new-folder") get a key; the rest go in ⋯, in this
   *  order, after the kit's own. An item keeps its `shortcut`, `checked`, `disabled` and `sub`. */
  actions?: MenuEntry[];
  /** A filter on the tree: a check in ⋯, a mark on ⋯ and a chip while it is on. */
  filter?: FilesFilter;
  /** Close every folder: Collapse all in ⋯ (the tree's `FileTreeHandle.collapseAll`). */
  collapseAll?: () => void;
};

/** The head's keys: New file, New folder, ⋯. Nothing at all when the app declares nothing. */
export function FilesHeadKeys({
  actions,
  filter,
  collapseAll,
  label = "More in Files",
}: FilesHeadProps & { label?: string }) {
  const { keys, more, marked } = filesHead(actions, { filter, collapseAll });
  return (
    <>
      {keys.map(({ id, icon, title, item }) => (
        <Key
          key={id}
          size="sm"
          kind="quiet"
          round
          className="files-key"
          icon={icon}
          label={title}
          disabled={item.disabled}
          title={item.disabled && item.why ? `${title}: ${item.why}` : title}
          onClick={item.run}
        />
      ))}
      {more.length > 0 && (
        <MenuKey
          size="sm"
          kind="quiet"
          round
          className="files-key files-more-key"
          icon="kebab-vertical"
          label={marked && filter ? `${label}, ${filter.label} is on` : label}
          data-marked={marked || undefined}
          menu="Files"
          items={more}
          gap={4}
          menuClassName="files-more"
        />
      )}
    </>
  );
}

/** The chip under the head while a filter is on: its name, and a key that clears it. */
export function FilesChip({ filter }: { filter?: FilesFilter }) {
  if (!filter?.on) return null;
  return (
    <div className="files-chip" role="status">
      <span>{filter.label}</span>
      <RemoveKey label={`Clear ${filter.label}`} onClick={filter.toggle} />
    </div>
  );
}

/** A kit Panel for the tree, with the Files head: the app's `tools` give way to `actions`, `filter` and `collapseAll`. */
export function FilesPanel({
  actions,
  filter,
  collapseAll,
  children,
  ...panel
}: Omit<ComponentProps<typeof Panel>, "tools"> & FilesHeadProps & { children?: ReactNode }) {
  const keys = <FilesHeadKeys actions={actions} filter={filter} collapseAll={collapseAll} />;
  const any = !!(actions?.length || filter || collapseAll);
  return (
    <Panel {...panel} tools={any ? keys : undefined}>
      <FilesChip filter={filter} />
      {children}
    </Panel>
  );
}
