// Which of the things asked for one after another is the last (paperboat-ui#1034): each takes a ticket as it is asked for,
// and what comes late asks its ticket whether it still is. A file that is slow to open never takes the place of the one
// picked after it.
import { useState } from "react";

/** A source of tickets: each call takes the next one, which says whether it still is the last taken. */
export function tickets(): () => () => boolean {
  let last = 0;
  return () => {
    const mine = ++last;
    return () => mine === last;
  };
}

/** One source of tickets for a component's life. */
export const useTickets = () => useState(tickets)[0];
