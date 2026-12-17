// A person as an initial in a disc: filled in their colour while they are here, outlined while they are elsewhere,
// dashed and grey once their connection is gone. The colour never stands alone: the letter is on it, and the name is
// the label (pointed at, and what a screen reader reads).
import type { CSSProperties } from "react";
import { personColor, personInitials } from "./personModel.ts";

/** Where a person is, as their disc shows it. */
export type PersonState = "here" | "away" | "lost";

export function PersonDisc({
  name,
  others,
  color = 1,
  state = "here",
  small = false,
  label,
  className = "",
}: {
  /** The person's name; its first letter is on the disc. */
  name: string;
  /** The names of the others they are shown with: names that start alike get more letters. */
  others?: readonly string[];
  /** Which colour they have: 1 for the first person; past five the colours repeat. */
  color?: number;
  /** Filled for here, outlined for away, dashed and grey for lost. */
  state?: PersonState;
  /** The 16 px disc beside a name, instead of the 22 px one. */
  small?: boolean;
  /** What the disc says when pointed at and to a screen reader, when it is more than the name. */
  label?: string;
  className?: string;
}) {
  const said = label ?? name;
  const letters = personInitials(name, others);
  return (
    <span
      className={`pb-person ${state}${letters.length > 1 ? " two" : ""}${small ? " small" : ""}${className ? ` ${className}` : ""}`}
      style={{ "--person": personColor(color) } as CSSProperties}
      role="img"
      aria-label={said}
      title={said}
    >
      {letters}
    </span>
  );
}
