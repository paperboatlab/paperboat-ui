// A tab's right-click menu, drawn like the file tree's (REBRAND "File menu"): a head naming the file over
// the menu (a preview's name in italic, "· preview" after it). The items come from tabMenu (tabs.ts); the host keeps the tab tinted while the menu is open.
import { useRef, type ReactNode } from "react";
import { useInWindow } from "../dialogs/inWindow.ts";
import { Menu, type MenuEntry } from "../menus/Menu.tsx";
import { FileIcon } from "../icons/FileIcon.tsx";

export function TabMenu({
  path,
  label,
  icon: own,
  preview,
  x,
  y,
  items,
  onClose,
}: {
  path: string;
  /** What the head names, as the tab shows it (a library tab's `Add` for its id `lib:Modelica.Blocks.Math.Add`); default the path's last part. */
  label?: string;
  /** In place of the file-type icon, as the tab shows it (the lock of a read-only tab). */
  icon?: ReactNode;
  preview?: boolean;
  x: number;
  y: number;
  items: MenuEntry[];
  onClose: () => void;
}) {
  const name = label ?? path.slice(path.lastIndexOf("/") + 1);
  const box = useRef<HTMLDivElement>(null);
  useInWindow(box, { x, y });
  return (
    <div ref={box} className="file-menu own">
      <div className="file-menu-head">
        <FileIcon name={path} className="file-menu-icon">
          {own}
        </FileIcon>
        <span className="file-menu-name">
          {preview ? (
            <>
              <i>{name}</i> · preview
            </>
          ) : (
            name
          )}
        </span>
      </div>
      <Menu label={`${name}: tab actions`} items={items} onClose={onClose} />
    </div>
  );
}
