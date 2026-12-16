// A small bar of tools at the top centre of a main view: the few keys an app leaves within reach while the panel that
// holds them all is closed (a drawing's tools and Save). The app renders it then, and not while the panel is open, inside
// the positioned box it lies over; at the top it never meets the run notch. In a narrow box its keys wrap. Its children
// are the kit's keys (Key, Segmented, a `.sep` between groups).
import type { ReactNode } from "react";

export function ToolBar({
  label,
  className = "",
  children,
}: {
  /** What its tools are, for a screen reader ("Drawing tools"). */
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`pb-toolbar${className ? ` ${className}` : ""}`} role="toolbar" aria-label={label}>
      {children}
    </div>
  );
}
