// What AppOffer says (paperboat#1254): an example names the versions of its app it opens with, and opening it where that
// app isn't there, or is older, fails with `needs_app`. Read here and put in words.

/** `paperboat example open <id> --json`'s `needs_app`. */
export type NeedsApp = {
  app: string;
  /** The app's name on screen: "Simplicial". */
  label: string;
  /** The lowest version the example opens with, "" when any does. */
  needed: string;
  /** The version here, "" when the app isn't installed. */
  have: string;
  action: "install" | "update";
  /** The example's name: "Rover lander". */
  example: string;
  /** Paperboat has to be updated to this version first. */
  paperboat?: string;
};

/** The offer a failed `example open --json` carries when its app isn't here or is older (`needs_app`), or none. */
export function appOffer(extra: unknown): NeedsApp | undefined {
  const n = extra && typeof extra === "object" ? (extra as { needs_app?: unknown }).needs_app : undefined;
  if (!n || typeof n !== "object") return undefined;
  const { app, label, needed, have, action, example, paperboat } = n as Record<string, unknown>;
  if (typeof app !== "string" || typeof example !== "string") return undefined;
  if (action !== "install" && action !== "update") return undefined;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    app,
    label: text(label) || app,
    needed: text(needed),
    have: text(have),
    action,
    example,
    ...(text(paperboat) ? { paperboat: text(paperboat) } : {}),
  };
}

/** An app that Paperboat closes for its update and opens again (`--reopen`), in a window of the Launcher. */
export type Reopens = {
  /** The app to update is the one asking: it is what closes. */
  self: boolean;
  /** What would end and not come back (the dry run's `ends`), a sentence each. */
  ends: readonly string[];
  /** Something is still calculating in the app that closes. */
  working?: boolean;
};

/** What an app says of closing, updating and opening again, before its key does anything. */
export const reopenSentence = (label: string) =>
  `${label} saves your work, closes, updates and opens again where you were.`;

/** The lines before the key: the close warning's where the app is still working, then what else ends. */
export const reopenLines = (label: string, { ends, working }: { ends: readonly string[]; working?: boolean }) => [
  ...(working ? [`${label} is still working. Closing now stops it; what it is doing or hasn't saved is lost.`] : []),
  ...ends,
];

/** The dry run's `ends` (`--reopen --dry-run --json`), a sentence each; none where Paperboat can't do that. */
export function reopenEnds(plan: unknown): string[] | undefined {
  const ends = plan && typeof plan === "object" ? (plan as { ends?: unknown }).ends : undefined;
  if (!Array.isArray(ends)) return undefined;
  return ends
    .map((e) => (e as { words?: unknown }).words)
    .filter((w): w is string => typeof w === "string")
    .map((w) => (/[.!?]$/.test(w) ? w : `${w}.`)); // a command's words have no full stop; a dialog's do
}

/** The offer's title, its sentence and its primary key: none where there is nothing to press, only Close. */
export function appOfferWords(
  n: NeedsApp,
  {
    guest = false,
    paperboatKey,
    inApp = false,
    reopen,
  }: { guest?: boolean; paperboatKey?: string; inApp?: boolean; reopen?: Reopens } = {},
): { title: string; text: string; ok?: string } {
  const opens = `${n.example} opens with ${n.needed ? `${n.label} ${n.needed}` : n.label}`,
    install = n.action === "install";
  if (n.paperboat) {
    const needs = `${opens}, which needs Paperboat ${n.paperboat}.`;
    if (guest) return { title: "Paperboat has to be updated", text: `${needs} The host has to update it.` };
    const title = "Update Paperboat first";
    return paperboatKey
      ? { title, text: needs, ok: paperboatKey }
      : { title, text: `${needs} Update it on the computer that runs this hub.` };
  }
  if (guest) {
    const there = install
      ? ", which the computer that shares this hub doesn't have"
      : `; the computer that shares this hub has ${n.have}`;
    return {
      title: install ? `${n.label} isn't installed` : `${n.label} has to be updated`,
      text: `${opens}${there}. The host has to ${n.action} it.`,
    };
  }
  const title = `${install ? "Install" : "Update"} ${n.label}?`,
    why = install ? `${opens}, which you don't have.` : `${opens}; you have ${n.have}.`;
  const key = install ? "Install and open" : "Update and open";
  if (inApp && reopen) return { title, text: reopen.self ? `${why} ${reopenSentence(n.label)}` : why, ok: key };
  if (inApp) {
    // an app isn't updated while it runs: the person closes it, and the Launcher does the rest
    const then = install ? "Install it in the Launcher." : `Close ${n.label}, then update it in the Launcher.`;
    return { title, text: `${why} ${then}`, ok: "Open Launcher" };
  }
  return { title, text: why, ok: key };
}
