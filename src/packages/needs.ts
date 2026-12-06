// What a file needs, in words (paperboat#259, P7): the rows of `paperboat package check --json`, as the NeedsNotice
// says them. Pure: NeedsNotice.tsx draws them; an app adds what only it knows (a row's `sub`, `detail`, its work).

/** One row of `paperboat package check`: what you have, and the install known to fit (none: nothing is offered). */
export type NeedCheck = {
  kind: string;
  name: string;
  range: string;
  state: "ok" | "missing" | "old" | "newer" | "unknown" | "unlicensed";
  have: string | null;
  /** Where what you have came from: its package, "loose", "" (the app's own). */
  from: string | null;
  install: { package: string; version: string; update: boolean; path?: string } | null;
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
    case "newer": return `you have ${r.have}, a newer major version: it may not open as made`;
    case "unlicensed": return "isn't available to you";
    default: return "isn't in any index you have, so nothing is offered";
  }
}

/** Its key: "Install control 0.3.1", "Update ibpsa to 3.0.1"; none when nothing is known to fit. */
export function needKey(r: NeedCheck): string | null {
  const i = r.install;
  if (!i || r.state === "ok") return null;
  return i.update ? `Update ${i.package} to ${i.version}` : `Install ${i.package} ${i.version}`;
}

/** The rows the notice shows: none while every need is met (and none is at work); else all, a met one beside them. */
export function needShown<T extends NeedRow>(rows: T[]): T[] {
  return rows.some((r) => r.state !== "ok" || r.work) ? rows : [];
}

/** The rows Install all takes: an install known to fit, and not already at work. */
export function installable<T extends NeedRow>(rows: T[]): T[] {
  return rows.filter((r) => needKey(r) && !r.work);
}
