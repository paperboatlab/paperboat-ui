import { markBase } from "./AppMark.tsx";

/** The Paperboat wordmark with its original mark and lettering. */
export function PaperboatLogo({ className }: { className?: string }) {
  return (
    <img
      className={className ? `paperboat-logo ${className}` : "paperboat-logo"}
      src={new URL("marks/paperboat/horizontal.svg", markBase()).href}
      width={132}
      height={20}
      alt="Paperboat"
      draggable={false}
    />
  );
}
