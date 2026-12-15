// A tab's right-click menu, drawn like the file tree's (REBRAND "File menu"): a head naming the file over
// the menu (a preview's name in italic, "· preview" after it). The items come from tabMenu (tabs.ts); the host keeps the tab tinted while the menu is open.
import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Menu, type MenuEntry } from "../menus/Menu.tsx";
import { fileIconFor } from "../icons/fileTypes.ts";
import { pageZoom } from "../theme/scale.ts";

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
  const { icon, tone } = fileIconFor(path.slice(path.lastIndexOf("/") + 1), "file");
  const z = pageZoom(); // the pointer is in screen pixels
  return (
    <div
      className="file-menu own"
      style={{ left: Math.min(x / z, innerWidth / z - 290), top: Math.min(y / z, innerHeight / z - 420) }}
    >
      <div className="file-menu-head">
        <span style={own ? undefined : { color: `var(--file-${tone})` }} className="file-menu-icon">
          {own ?? <Icon name={icon} />}
        </span>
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
