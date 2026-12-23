// A version as the container and its kinds write it.

/** `"1.0"` as `[1, 0]`, or undefined when it isn't major.minor. */
export function parseVersion(v: unknown): [number, number] | undefined {
  const m = typeof v === "string" ? /^(\d+)\.(\d+)$/.exec(v) : null;
  return m ? [Number(m[1]), Number(m[2])] : undefined;
}
