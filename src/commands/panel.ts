// What the search panel lists and says (Search.tsx): its rows under their headings, in the order shown, with the
// missing step under a row that can't run and the guide last; Enter's word for a row, and the line of help's sentence.
// Pure.

import { EXAMPLES_TO_INSTALL_LABEL } from "./commands.ts";
import { withKitWords } from "./commandWords.ts";
import type { SearchItem } from "./Search.tsx";

/** The heading of what is not installed: after all the rest, three rows at most, Enter installs. */
export const NOT_INSTALLED = "Not installed";
/** The heading of the rows the panel starts with, when nothing is typed. */
export const FIRST_STEPS = "First steps";
/** What is picked in the app: its kind, as rows name it in `on` ("block"), and its name, as the heading says it
 *  ("Gain", "3 blocks", "a face"). */
export type Picked = { kind: string; name: string };
const HELP = "Help";

// With nothing typed: Commands, what the app adds, its files and variables, settings, what is not installed, Help
const PLACE: Record<string, number> = {
  Commands: 0,
  Files: 2,
  Notes: 2,
  Variables: 3,
  Settings: 4,
  [NOT_INSTALLED]: 5,
  [EXAMPLES_TO_INSTALL_LABEL]: 5,
  [HELP]: 6,
};
const AFTER = [NOT_INSTALLED, EXAMPLES_TO_INSTALL_LABEL];
// a list is read, not scrolled for ever, and a key press draws no more than this
const PER_HEADING = 100;
const NARROWED = 300;

/** A row found for what is typed. */
export type Found = { it: SearchItem; at: number[]; word?: string; weak?: boolean };

export type PanelRow = {
  it: SearchItem;
  /** The letters of its label to mark. */
  at: number[];
  /** The word that found it, when the label doesn't say it. */
  word?: string;
  /** The item's id, or `first-<id>` where it stands as another row's missing step. */
  id: string;
  /** The heading it stands under; "" for the guide when "Help" is said higher up. */
  group: string;
  /** It is the missing step of the row over it: "First: …". */
  step?: boolean;
};

export function panelRows({
  items,
  found,
  more = [],
  only,
  picked,
  start,
  limit,
  grouped,
  ordered,
  guide,
}: {
  items: readonly SearchItem[];
  /** The rows for what is typed, best first; none while nothing is typed. */
  found?: readonly Found[];
  /** Rows that come after them (a picker's Create “…”). */
  more?: readonly Found[];
  /** The one heading shown (Tab). */
  only?: string;
  /** With nothing typed: first the rows made for it that can run now, under "For <its name>". */
  picked?: Picked;
  /** With nothing typed: these rows, by id, in place of the list. */
  start?: readonly string[];
  /** With nothing typed: at most this many rows. */
  limit?: number;
  /** The headings stay in the order the items first name them. */
  grouped?: boolean;
  /** So they do with nothing typed: a menu at the cursor or on a line lists as its items do. */
  ordered?: boolean;
  /** The last row of what is typed: it looks for it in the guide. */
  guide?: SearchItem;
}): PanelRow[] {
  const row = ({ it, at, word }: Found, group = it.group): PanelRow => ({ it, at, word, id: it.id, group });
  const forPicked = picked && `For ${picked.name}`;
  let list: PanelRow[];
  if (found) {
    let missing = 0;
    list = found.filter((f) => f.it.group !== NOT_INSTALLED || (!f.weak && missing++ < 3)).map((f) => row(f));
  } else {
    const made = items.filter((it) => picked && !only && !it.disabled && it.on?.includes(picked.kind));
    const begin = only ? [] : (start ?? []).flatMap((id) => items.find((it) => it.id === id) ?? []);
    const others = (list: readonly SearchItem[]) => list.filter((it) => !made.includes(it));
    const count = new Map<string, number>();
    const fits = (it: SearchItem) => {
      if (only) return it.group === only && limitTo(it.group, limit ?? NARROWED);
      return it.group !== NOT_INSTALLED && (limit !== undefined || limitTo(it.group, PER_HEADING));
    };
    const limitTo = (group: string, most: number) => {
      count.set(group, (count.get(group) ?? 0) + 1);
      return count.get(group)! <= most;
    };
    list = [
      ...made.map((it) => row({ it, at: [] }, forPicked)),
      ...(begin.length
        ? others(begin).map((it) => row({ it, at: [] }, FIRST_STEPS))
        : others(items)
            .filter(fits)
            .slice(0, limit)
            .map((it) => row({ it, at: [] }))),
    ];
  }

  // a heading per group: in the order of the best row, or with nothing typed in the panel's own
  const after = more.map((f) => row(f));
  if (grouped) list = [...list, ...after];
  const first = new Map<string, number>();
  for (const group of [...(grouped ? items.map((it) => it.group) : []), ...list.map((r) => r.group)])
    if (!first.has(group)) first.set(group, first.size);
  const rank = (group: string) =>
    found ? Number(AFTER.includes(group)) : group === forPicked ? -1 : ordered ? 0 : (PLACE[group] ?? 1);
  const place = (group: string) => (grouped ? 0 : rank(group)) * 1e6 + first.get(group)!;
  list.sort((a, b) => place(a.group) - place(b.group));
  if (!grouped) list = [...list, ...after];
  if (!found) return list;

  // the missing step right under a row that can't run; a row already shown as a step isn't listed again below
  const stepped = new Set<string>();
  list = list.flatMap((r) => {
    if (stepped.has(r.it.id)) return [];
    const step = r.it.disabled && r.it.first ? items.find((it) => it.id === r.it.first) : undefined;
    if (!step || stepped.has(step.id)) return [r];
    stepped.add(step.id);
    return [r, { it: step, at: [], id: `first-${step.id}`, group: r.group, step: true }];
  });
  if (guide) {
    // no heading where "Help" is said higher up, or the one heading is in the field: a rule sets it off
    const said = !!only || (list.some((r) => r.group === HELP) && list[list.length - 1].group !== HELP);
    list.push({ it: guide, at: [], id: guide.id, group: said ? "" : HELP });
  }
  return list;
}

// Enter's word by the heading a row stands under
const WORDS: Record<string, string> = {
  Blocks: "add",
  Parts: "add",
  Insert: "insert",
  Files: "open",
  Notes: "open",
  Stations: "open",
  Tags: "open",
  Diagrams: "open",
  Pages: "open",
  Headings: "open",
  Recent: "open",
  Running: "switch",
  Variables: "show",
  Figures: "show",
  Settings: "change",
  [NOT_INSTALLED]: "install and add",
  [EXAMPLES_TO_INSTALL_LABEL]: "install and open",
};

/** The word beside Enter: the row's own, else the search's where it says more than "run" (quick add's "add here"),
 *  else by the row's heading; a command that asks for more ("…") opens. */
export const enterWord = (it: SearchItem, action?: string): string =>
  it.action ?? (action && action !== "run" ? action : (WORDS[it.group] ?? (it.label.endsWith("…") ? "open" : "run")));

// a reason as a sentence, where an app wrote it for a tooltip ("open a note first"); a file's name keeps its letters
const sentence = (why: string) => {
  const said = /^\p{Ll}[\p{L}']*(?=[\s,:;]|$)/u.test(why) ? why[0].toUpperCase() + why.slice(1) : why;
  return /[.!?…]$/.test(said) ? said : `${said}.`;
};

/** What the line of help says of a row: why it can't run, else what it does (the kit's commands have theirs). */
export const helpText = (it: SearchItem): string | undefined =>
  it.disabled && it.why ? sentence(it.why) : withKitWords(it).description;

/** Whether the panel has a line of help for these rows: then it, and the list, keep one height. */
export const hasHelp = (items: readonly SearchItem[]): boolean =>
  items.some((it) => !!(it.menu || it.drawing || helpText(it)));
