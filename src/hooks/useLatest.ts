// A ref that always holds this render's value, for a callback made once (uPlot's hooks, a listener) to read the
// current one. A handler may also set it ahead of the next render.
import { useRef } from "react";

/** A ref set to `value` on every render. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}
