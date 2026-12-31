// What a file needs, in words (paperboat#259, P7): the rows of `paperboat package check --json`, as the NeedsNotice
// says them. Pure: NeedsNotice.tsx draws them; an app adds what only it knows (a row's `sub`, `detail`, its work).
import { refusal } from "../feedback/details.ts";
import { reopenEnds } from "../offers/appOfferModel.ts";

/** One row of `paperboat package check`: what you have, and the install known to fit (none: nothing is offered). */
export type NeedCheck = {
  kind: string;
  name: string;
  /** What a person calls it, where the answer says it (a package's label): the notice shows it for `name`. */
  label?: string;
  range: string;
  /** unreadable: a range the CLI can't read (paperboat#363), said on its row; the other needs are checked. */
  state: "ok" | "missing" | "old" | "newer" | "unknown" | "unlicensed" | "unreadable";
  have: string | null;
  /** Where what you have came from: its package, "loose", "" (the app's own). */
  from: string | null;
  install: { package: string; label?: string; version: string; update: boolean; path?: string } | null;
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

/** "control ^0.3.1", the need by its label where the row has one. */
export function needWhat(r: Pick<NeedCheck, "name" | "label" | "range">): string {
  const name = r.label || r.name;
  return r.range ? `${name} ${r.range}` : name;
}

/** What the row's install is called: the package's label, else its name. */
export const installName = (i: NonNullable<NeedCheck["install"]>) => i.label || i.package;

// "package control 0.3.1 fits"; a missing one another package brings (the library Buildings, the package buildings)
// "has it", as the mockup words it
const offer = (r: NeedCheck) => {
  const i = r.install!;
  return `package ${installName(i)} ${i.version} ${r.state === "missing" && i.package !== r.name ? "has it" : "fits"}`;
};

/** The row's words: what is wrong and the one install known to fit, else why nothing is offered. A guest of a shared
 *  hub, who may not install, reads that the host has to, in place of the install. */
export function needWords(r: NeedCheck, guest = false): string {
  if (guest && r.install && r.state === "missing") return "isn't installed. The host has to install it.";
  if (guest && r.install && r.state === "old") return `the host has ${r.have}, older, and has to update it.`;
  switch (r.state) {
    case "ok":
      return `you have ${r.have ?? ""}`.trim();
    case "missing":
      return r.install ? `isn't installed: ${offer(r)}` : "isn't installed, and no version known fits";
    case "old":
      return r.install
        ? `you have ${r.have}, older: ${offer(r)}`
        : `you have ${r.have}, older, and no version known fits`;
    case "newer":
      return newerWords(r.have ?? "", r.range);
    case "unlicensed":
      return "isn't available to you";
    case "unreadable":
      return "its range isn't one Paperboat reads, so it can't be checked";
    default:
      return "isn't in any index you have, so nothing is offered";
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
  for (const part of range
    .replace(/(\^|>=|<=|<|=)\s+/g, "$1")
    .split(/[\s,]+/)
    .filter(Boolean)) {
    // "^ 1.0.0" is "^1.0.0"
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
  return p && !p.breaks
    ? `you have ${have}, newer than the ${p.base} it was made with`
    : `you have ${have}, a newer major version: it may not open as made`;
}

/** Its key: "Install control 0.3.1", "Update ibpsa to 3.0.1"; none when nothing is known to fit. */
export function needKey(r: NeedCheck): string | null {
  const i = r.install;
  if (!i || r.state === "ok") return null;
  return i.update ? `Update ${installName(i)} to ${i.version}` : `Install ${installName(i)} ${i.version}`;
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

/** A row's work: installing, done, or refused (`why`: the whole of what the CLI said, for Details). */
export type NeedWork = NonNullable<NeedRow["work"]>;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A refused install on its row, as the mockup words it: "can't be installed · <the reason> · nothing was changed",
 *  and the whole of what the CLI said for Details. The reason is what follows the CLI's "…; nothing was changed:" (two
 *  lines at most), else its first two lines, each without the "<name> can't be installed:" lead-in
 *  (paperboat-ui#221: Articula's, Simplicial's and Malachite's words, once). */
export function refusedWork(name: string, why: string): NeedWork {
  const lead = new RegExp(`^${escapeRegExp(name)}(\\s+\\S+)? can't be installed[:;]\\s*`);
  let lines = refusal(why)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const at = lines.findIndex((l) => /nothing was changed[:.]?$/.test(l));
  lines = at >= 0 && lines.length > at + 1 ? lines.slice(at + 1, at + 3) : lines.slice(0, 2);
  const reason = lines
    .map((l) => l.replace(lead, ""))
    .join("; ")
    .replace(/[;:,]?\s*nothing was changed[:.]?$/, "")
    .replace(/:$/, "")
    .trim();
  return { state: "failed", text: `can't be installed${reason ? ` · ${reason}` : ""} · nothing was changed`, why };
}

/** A check's fresh rows, with the work of the rows before them kept where it still holds: an install at work goes on
 *  (in the background, a check meanwhile never wipes it), and a refusal stays said while its need is unmet. Only an
 *  install's work is kept (a row that offered one); a row that brings its own work keeps that. */
export function keepWork<T extends NeedRow>(fresh: T[], was: readonly NeedRow[]): T[] {
  return fresh.map((r) => {
    if (r.work) return r;
    const old = was.find((x) => x.kind === r.kind && x.name === r.name);
    const w = old?.install ? old.work : undefined;
    return w && (w.state === "working" || (w.state === "failed" && r.state !== "ok")) ? { ...r, work: w } : r;
  });
}

/** What an install would change besides, by its dry run. */
export type PlanChanges = {
  /** What is updated with it: what, and "from → to". */
  rows: (readonly [what: string, versions: string])[];
  /** The apps among them, which the app's install updates first. */
  apps: string[];
  /** One of those apps wants a newer Paperboat first: "Simplicial 0.19.0", and that Paperboat. */
  paperboat?: { needs: string; version: string };
  /** The dry run had `--reopen`, and Paperboat can do it: what would end and not come back, a sentence each. */
  ends?: string[];
};

/** `package install … --dry-run --json`'s `updates` (packages it needs newer) and `app_updates` (apps updated first).
 *  Nothing where the plan has problems (`ok` false): the install says them. */
export function planChanges(plan: unknown): PlanChanges {
  const out: PlanChanges = { rows: [], apps: [] };
  const p = (plan && typeof plan === "object" ? plan : {}) as {
    ok?: unknown;
    updates?: unknown;
    app_updates?: unknown;
  };
  if (p.ok === false) return out;
  const ends = reopenEnds(plan);
  if (ends) out.ends = ends;
  const each = (v: unknown) => (Array.isArray(v) ? (v as Record<string, string>[]) : []);
  for (const a of each(p.app_updates)) {
    const label = a.label || a.app;
    out.rows.push([label, `${a.from} → ${a.to}`]);
    out.apps.push(a.app);
    if (a.paperboat) out.paperboat ??= { needs: `${label} ${a.needed}`, version: a.paperboat };
  }
  for (const u of each(p.updates)) out.rows.push([u.name, `${u.from} → ${u.to}`]);
  return out;
}

/** The changes of several installs as one question: each thing once. */
export function mergedChanges(all: readonly PlanChanges[]): PlanChanges {
  const rows = new Map(all.flatMap((c) => c.rows).map((r) => [r[0], r]));
  const paperboat = all.find((c) => c.paperboat)?.paperboat;
  const ends = all.some((c) => c.ends) ? [...new Set(all.flatMap((c) => c.ends ?? []))] : undefined;
  return {
    rows: [...rows.values()],
    apps: [...new Set(all.flatMap((c) => c.apps))],
    ...(paperboat && { paperboat }),
    ...(ends && { ends }),
  };
}
