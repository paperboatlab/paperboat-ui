// A line about what is on screen, with the keys that go with it: "No connection · You can keep typing" (Malachite's line
// while its connection is lost, moved here for every app), or what happened to a file, over its text. In the flow of its
// parent (a panel, the bay) it wears ExampleBanner's look (parts.css). `float` puts it over the window's foot instead, as
// Malachite's line, so nothing under it moves.
import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import type { IconName } from "../icons/iconSet.ts";

/** One line of words and its keys. */
export function Banner({
  children,
  keys,
  icon,
  label,
  float,
  className,
}: {
  /** The words. */
  children: ReactNode;
  /** Its keys (`Key size="sm"`), at the right; under the words where the line has no room for both. */
  keys?: ReactNode;
  icon?: IconName;
  label?: string;
  /** Over the window's foot, in the middle, not in the flow. */
  float?: boolean;
  className?: string;
}) {
  return (
    <div
      className={["pb-banner", float && "float", className].filter(Boolean).join(" ")}
      role="status"
      aria-label={label}
    >
      <p>
        {icon && <Icon name={icon} />}
        {children}
      </p>
      {keys && <span className="pb-banner-keys">{keys}</span>}
    </div>
  );
}
