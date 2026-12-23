// A file's or folder's mark: its type's icon in that type's tone (fileTypes.ts), as the tree, a tab, a menu's head, a
// list's row and the Start page draw it.
import type { ReactNode } from "react";
import { fileIconFor } from "./fileTypes.ts";
import { Icon } from "./Icon.tsx";

export function FileIcon({
  name,
  kind = "file",
  open,
  container,
  size,
  className,
  children,
}: {
  /** The file's name or path. */
  name: string;
  kind?: "file" | "folder";
  /** A folder shown open. */
  open?: boolean;
  /** A `.pbr`'s manifest `kind` (fileIconFor). */
  container?: string;
  size?: number;
  /** The span's class, which lays it out; without one the span fits the icon. */
  className?: string;
  /** In place of the type's icon, and without its tone (a read-only tab's lock, a row's own glyph). */
  children?: ReactNode;
}) {
  const { icon, tone } = fileIconFor(name, kind, open, container);
  return (
    <span
      className={className}
      style={{
        color: children == null ? `var(--file-${tone})` : undefined,
        display: className ? undefined : "inline-flex",
      }}
    >
      {children ?? <Icon name={icon} size={size} />}
    </span>
  );
}
