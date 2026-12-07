// What a file needs, in words (paperboat#259, P7): the rows of `paperboat package check --json`, as the NeedsNotice
// says them. Pure: NeedsNotice.tsx draws them; an app adds what only it knows (a row's `sub`, `detail`, its work).

/** One row of `paperboat package check`: what you have, and the install known to fit (none: nothing is offered). */
export type NeedCheck = {
  kind: string;
  name: string;
  range: string;
  /** unreadable: a range the CLI can't read (paperboat#363), said on its row; the other needs are checked. */
  state: "ok" | "missing" | "old" | "newer" | "unknown" | "unlicensed" | "unreadable";
  have: string | null;
  /** Where what you have came from: its package, "loose", "" (the app's own). */
  from: string | null;
  install: { package: string; version: string; update: boolean; path?: string } | null;
  /** Why nothing is offered, in the CLI's words (an unreadable range: "'^0.1' isn't a range Paperboat reads"). */
  why?: string;
};

/** A row as the notice shows it: the check, what the app says under its name (`sub`) or instead of the words
 *  (`detail`), and the work on it: installing, done, or refused (`why`: the whole of what the CLI said). */
export type NeedRow = NeedCheck & {
  sub?: string;
  detail?: string;
  work?: { state: "working" | "done" | "failed"; text: string; why?: string };
};

/** "control ^0.3.1". */
export function needWhat(r: Pick<NeedCheck, "name" | "range">): string {
  return r.range ? `${r.name} ${r.range}` : r.name;
}

// "package control 0.3.1 fits"; a missing one another package brings (the library Buildings, the package buildings)
// "has it", as the mockup words it
const offer = (r: NeedCheck) => {
  const i = r.install!;
  return `package ${i.package} ${i.version} ${r.state === "missing" && i.package !== r.name ? "has it" : "fits"}`;
};

/** The row's words: what is wrong and the one install known to fit, else why nothing is offered. */
export function needWords(r: NeedCheck): string {
  switch (r.state) {
    case "ok": return `you have ${r.have ?? ""}`.trim();
    case "missing": return r.install ? `isn't installed: ${offer(r)}` : "isn't installed, and no version known fits";
    case "old": return r.install ? `you have ${r.have}, older: ${offer(r)}` : `you have ${r.have}, older, and no version known fits`;
    case "newer": return newerWords(r.have ?? "", r.range);
    case "unlicensed": return "isn't available to you";
    case "unreadable": return "its range isn't one Paperboat reads, so it can't be checked";
    default: return "isn't in any index you have, so nothing is offered";
  }
}

type Version = [number, number, number];
const version = (s: string): Version | null => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(s.trim());
  return m ? [+m[1], +m[2], +m[3]] : null;
};
const before = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** What a version past the range means (the CLI's past_of): the version it was made with (the range's lowest lower
 *  bound: ^, >= or exact), and whether a newer one breaks: a newer major, or before 1.0 a newer minor (SemVer lets a
 *  0.x minor break). None when the range has no lower bound or either can't be read. */
export function pastOf(have: string, range: string): { base: string; breaks: boolean } | null {
  const h = version(have);
  let base: Version | null = null;
  for (const part of range.replace(/(\^|>=|<=|<|=)\s+/g, "$1").split(/[\s,]+/).filter(Boolean)) {  // "^ 1.0.0" is "^1.0.0"
    const m = /^(\^|>=|=)?\s*(.+)$/.exec(part);
    if (!m || part.startsWith("<")) continue;
    const v = version(m[2]);
    if (v && (!base || before(v, base) < 0)) base = v;
  }
  if (!h || !base) return null;
  return { base: base.join("."), breaks: h[0] > base[0] || (base[0] === 0 && h[0] === 0 && h[1] > base[1]) };
}

// a newer row: a break warns (the approved words); within a compatible version it only says so (the owner, 2026-12-06)
function newerWords(have: string, range: string): string {
  const p = pastOf(have, range);
  return p && !p.breaks ? `you have ${have}, newer than the ${p.base} it was made with` : `you have ${have}, a newer major version: it may not open as made`;
}

/** Its key: "Install control 0.3.1", "Update ibpsa to 3.0.1"; none when nothing is known to fit. */
export function needKey(r: NeedCheck): string | null {
  const i = r.install;
  if (!i || r.state === "ok") return null;
  return i.update ? `Update ${i.package} to ${i.version}` : `Install ${i.package} ${i.version}`;
}

/** Met: what you have fits, or is newer within a compatible version (said, never warned: the owner, 2026-12-06). */
export function needMet(r: NeedCheck): boolean {
  if (r.state === "ok") return true;
  const p = r.state === "newer" ? pastOf(r.have ?? "", r.range) : null;
  return !!p && !p.breaks;
}

/** The rows the notice shows: none while every need is met (and none is at work); else all, a met one beside them. */
export function needShown<T extends NeedRow>(rows: T[]): T[] {
  return rows.some((r) => !needMet(r) || r.work) ? rows : [];
}

/** The rows Install all takes: an install known to fit, and not already at work. */
export function installable<T extends NeedRow>(rows: T[]): T[] {
  return rows.filter((r) => needKey(r) && !r.work);
}
