// Two made-up apps with Boards, for the tests: one whose cards are figures and variables of scripts (as Julix's are),
// one whose cards are runs of a model (as Articula's are). Between them they need all the kit leaves to an app.
import { BoardInvalid, boardFiles, fieldsOf, type KeptCard } from "../src/board/boardFile.js";

const KINDS = ["figure", "plot", "variable"] as const;
const SHOWS = ["number", "table", "plot"] as const;

/** A figure (or one plot of it) of a script's latest run, or a variable. */
export type FigureCard = KeptCard & {
  kind: (typeof KINDS)[number];
  script?: string;
  figure?: number;
  plot?: number;
  run?: string;
  name?: string;
  show?: (typeof SHOWS)[number];
};
export const figureFiles = boardFiles<FigureCard>({
  keys: ["kind", "script", "figure", "plot", "run", "name", "show"],
  read(f) {
    const kind = f.oneOf("kind", KINDS) ?? f.fail("kind is missing");
    const card: Omit<FigureCard, keyof KeptCard> = { kind };
    if (kind === "variable") card.name = f.text("name", true);
    else {
      card.script = f.text("script", true);
      card.figure = f.whole("figure", 1) ?? f.fail("figure is missing");
      const run = f.text("run");
      if (run !== undefined) card.run = /^[\w-]+$/.test(run) ? run : f.fail("run must be a run's id");
      if (kind === "plot") card.plot = f.whole("plot", 1) ?? f.fail("plot is missing");
    }
    const show = f.oneOf("show", SHOWS);
    if (show) card.show = show;
    return card;
  },
});

/** What a pinned figure or variable keeps. */
export type FigurePin = { kind: "figure" | "variable"; time: string; picture?: string; value?: number };
export function readFigurePin(v: unknown): FigurePin {
  if (typeof v !== "object" || v === null || Array.isArray(v))
    throw new BoardInvalid("the pinned data must be a table");
  const f = fieldsOf(v as Record<string, unknown>, "the pinned data");
  const kind = f.oneOf("kind", ["figure", "variable"] as const) ?? f.fail("kind must be figure or variable");
  const time = f.text("time", true);
  if (kind === "variable") return { kind, time, value: f.whole("value", 0) };
  return { kind, time, picture: f.text("picture") ?? f.fail("a figure keeps its picture") };
}

/** One run of a model, or several compared. */
export type RunCard = KeptCard & { model: string; runs: string[]; show?: string[] };
export const runFiles = boardFiles<RunCard>({
  keys: ["model", "runs", "show"],
  read(f) {
    const texts = (key: string) => {
      const v = f.value(key);
      if (v === undefined) return undefined;
      return Array.isArray(v) && v.every((x) => typeof x === "string")
        ? (v as string[])
        : f.fail(`${key} must be a list of names`);
    };
    const card: Omit<RunCard, keyof KeptCard> = {
      model: f.text("model", true),
      runs: texts("runs") ?? f.fail("runs is missing"),
    };
    const show = texts("show");
    if (show) card.show = show;
    return card;
  },
});
