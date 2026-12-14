// Release versions (x.y.z, optionally -pre, +build and a leading v), compared the SemVer way: by number, a prerelease
// before its release. What the package panel offers as an update, and the Launcher's channels.
const parse = (v: string) => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(v.trim());
  return m ? { n: [+m[1], +m[2], +m[3]], pre: m[4] ? m[4].split(".") : [] } : null;
};

/**
 * Above 0 when `a` is newer than `b`; NaN when either is not a release version ("dev", "—"). SemVer's order, as the
 * CLI's compare_versions: numbers, then what follows the - (none after any; a nightly of main above every other
 * prerelease of its version), its dot parts numbers numerically and before words. A build part (+...) is ignored.
 */
export function compareVersions(a: string, b: string): number {
  const x = parse(a),
    y = parse(b);
  if (!x || !y) return Number.NaN;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] - y.n[i];
  if (!x.pre.length || !y.pre.length) return (x.pre.length ? 0 : 1) - (y.pre.length ? 0 : 1);
  const nightly = (p: string[]) => p[0] === "nightly";
  if (nightly(x.pre) !== nightly(y.pre)) return nightly(x.pre) ? 1 : -1;
  const num = (s: string) => /^\d+$/.test(s);
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const s = x.pre[i],
      t = y.pre[i];
    if (s === undefined || t === undefined) return s === undefined ? -1 : 1;
    if (num(s) && num(t)) {
      if (s.length !== t.length) return s.length - t.length; // no leading zeros: longer is larger, past 2^53 too
      if (s !== t) return s < t ? -1 : 1;
    } else if (num(s) !== num(t)) return num(s) ? -1 : 1;
    else if (s !== t) return s < t ? -1 : 1;
  }
  return 0;
}

/**
 * What to offer as an update: the newest of `releases` when it is newer than `installed`. An install
 * that is no release (a branch such as "dev", or no version at all) is offered the newest release:
 * nothing says how old it is.
 */
export function newerRelease(installed: string | undefined, releases: readonly string[] = []): string | undefined {
  let best: string | undefined;
  for (const r of releases) if (parse(r) && (!best || compareVersions(r, best) > 0)) best = r;
  if (!best) return undefined;
  return !installed || !parse(installed) || compareVersions(best, installed) > 0 ? best : undefined;
}
