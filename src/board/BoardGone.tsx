// A card with nothing to show now (its variable or figure gone, its pinned copy missing): the Instrument frame, greyed
// and idle, saying why. Its × and its own keys stay on, as on any card (Board.tsx puts them over the face).
import type { ReactNode } from "react";
import { Instrument } from "../plot/Instrument.tsx";

/** The face of a card whose source is gone: `why` in words, in its dashed frame. */
export function BoardGone({ name, detail, why }: { name: ReactNode; detail?: ReactNode; why: ReactNode }) {
  return <Instrument name={name} detail={detail} idle hint={why} className="pb-board-gone" />;
}
