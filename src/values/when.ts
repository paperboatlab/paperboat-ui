// A moment in a few characters, for a caption, a list row or a tooltip: its time today, else its date. The apps each
// wrote their own; the options are the words they chose (julix, malachite).

/** What the date says once it is not today: "12 Dec", "14 Dec 2026" (the user's locale), "2026-12-14" or "12-14". */
export type WhenDate = "day-month" | "year" | "iso" | "month-day";

export type ShortWhenOptions = {
  /** What today is: the present moment. */
  now?: Date;
  /** Today's time after the word "today": "today 14:02". */
  word?: boolean;
  /** Its date, then (default "day-month"). "iso" and "month-day" are cut from the ISO string, so they are the UTC date. */
  date?: WhenDate;
  /** The time after a date: "12 Dec 14:02". An "iso" date takes the ISO string's (UTC) time. */
  time?: boolean;
  /** Today's time in UTC (the ISO string's), not the local one. */
  utc?: boolean;
};

/** A time as "14:02" (local); "" for what is no time (a run not made yet, an empty string). */
export function clockTime(at: Date | number | string | undefined): string {
  if (at === undefined || at === "") return "";
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : d.toTimeString().slice(0, 5);
}

/** `at` as its time when it is today, else its date (and time, with `time`); "" for what is no time. */
export function shortWhen(at: Date | number | string, o: ShortWhenOptions = {}): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const iso = d.toISOString();
  if (d.toDateString() === (o.now ?? new Date()).toDateString()) {
    const t = o.utc ? iso.slice(11, 16) : clockTime(d);
    return o.word ? `today ${t}` : t;
  }
  const date = o.date ?? "day-month";
  const day = {
    "day-month": () => `${d.getDate()} ${d.toLocaleString("en", { month: "short" })}`,
    year: () => d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }),
    iso: () => iso.slice(0, 10),
    "month-day": () => iso.slice(5, 10),
  }[date]();
  if (!o.time) return day;
  return `${day} ${date === "iso" ? iso.slice(11, 16) : clockTime(d)}`;
}
