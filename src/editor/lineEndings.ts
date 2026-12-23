// A file keeps its own line endings (paperboat-ui#488). CodeMirror counts every line break as one position and writes
// "\n" for it, so what the file had is kept beside the document: its usual ending (most of its breaks have it, and a
// new line takes it) and a mark on each break that differs. A line nobody touched keeps its mark, and an undo that
// brings a line back brings its mark too.
import { invertedEffects } from "@codemirror/commands";
import {
  type EditorState,
  MapMode,
  type Range,
  RangeSet,
  RangeValue,
  StateEffect,
  StateField,
  type Transaction,
} from "@codemirror/state";

type Break = "\n" | "\r\n" | "\r";

class Mark extends RangeValue {
  readonly as: Break;
  constructor(as: Break) {
    super();
    this.as = as;
  }
  eq(other: RangeValue) {
    return other instanceof Mark && other.as === this.as;
  }
}
// a mark stands at its break: what is typed before the break pushes it on, and when the break goes, so does the mark
Mark.prototype.startSide = Mark.prototype.endSide = 1;
Mark.prototype.mapMode = MapMode.TrackAfter;
const MARKS: Record<Break, Mark> = { "\n": new Mark("\n"), "\r\n": new Mark("\r\n"), "\r": new Mark("\r") };

type Endings = { usual: Break; other: RangeSet<Mark> };
type Placed = { at: number; mark: Mark };

/** `text`'s endings, at their places in the document CodeMirror makes of it. */
function endingsOf(text: string): Endings {
  const found = [...text.matchAll(/\r\n?|\n/g)];
  const count = { "\n": 0, "\r\n": 0, "\r": 0 };
  for (const m of found) count[m[0] as Break]++;
  let usual = (found[0]?.[0] ?? "\n") as Break; // the first, when two are as many
  for (const b of ["\r\n", "\n", "\r"] as const) if (count[b] > count[usual]) usual = b;
  const other: Range<Mark>[] = [];
  let cut = 0; // CR LF is one position in the document
  for (const m of found) {
    const at = m.index - cut;
    cut += m[0].length - 1;
    if (m[0] !== usual) other.push(MARKS[m[0] as Break].range(at));
  }
  return { usual, other: RangeSet.of(other) };
}

const placed = ({ at, mark }: Placed) => mark.range(at);

// Enter at the end of a line puts the new break before that line's own, and taking away the lines after it takes its
// own: the line itself wasn't touched either way, so its mark goes on the break that now ends it.
function withTheirLines(tr: Transaction, before: RangeSet<Mark>, after: RangeSet<Mark>): RangeSet<Mark> {
  const doc = tr.startState.doc;
  let marks = after;
  tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
    const line = doc.lineAt(fromA);
    const atEnd = fromA > line.from && line.number < doc.lines && !/\S/.test(line.text.slice(fromA - line.from));
    const wholeLines = toA === doc.lineAt(toA).to && (!inserted.length || !inserted.line(1).length);
    if (!atEnd || !wholeLines) return;
    let own: Mark | undefined;
    before.between(line.to, line.to, (_from, _to, mark) => {
      own = mark;
    });
    const ends = fromB < tr.newDoc.length && tr.newDoc.lineAt(fromB).to === fromB; // else the text ends there
    marks = marks.update({
      filter: (at) => at !== fromB && at !== toB,
      add: own && ends ? [placed({ at: fromB, mark: own })] : [],
      sort: true,
    });
  });
  return marks;
}

const taken = StateEffect.define<Endings>({
  map: ({ usual, other }, changes) => ({ usual, other: other.map(changes) }),
});
const restored = StateEffect.define<{ from: number; to: number; marks: Placed[] }>({
  map: ({ from, to, marks }, changes) => ({
    from: changes.mapPos(from, -1),
    to: changes.mapPos(to, 1),
    marks: marks.flatMap(({ at, mark }) => {
      const now = changes.mapPos(at, 1, MapMode.TrackAfter);
      return now === null ? [] : [{ at: now, mark }];
    }),
  }),
});

const field = StateField.define<Endings>({
  create: () => endingsOf(""),
  update(was, tr) {
    let { usual, other } = was;
    if (tr.docChanged && other.size) other = withTheirLines(tr, other, other.map(tr.changes));
    for (const e of tr.effects) {
      if (e.is(taken)) ({ usual, other } = e.value);
      else if (e.is(restored)) {
        const { from, to, marks } = e.value;
        other = other.update({
          filterFrom: from,
          filterTo: to,
          filter: (at) => at < from || at > to,
          add: marks.map(placed),
          sort: true,
        });
      }
    }
    return usual === was.usual && other === was.other ? was : { usual, other };
  },
});

// what Ctrl Z needs: the marks where a change is made as they were, or all of them when a text came from elsewhere
const undone = invertedEffects.of((tr) => {
  const was = tr.startState.field(field, false);
  if (!was) return [];
  if (tr.effects.some((e) => e.is(taken))) return [taken.of(was)];
  const effects: StateEffect<unknown>[] = [];
  // no marks to bring back, except that a redo must end with none where an undo leaves none
  if (!was.other.size && !tr.isUserEvent("undo")) return effects;
  tr.changes.iterChangedRanges((from, to) => {
    // `to` with them: the break just after the change may be given another line's mark
    const marks: Placed[] = [];
    was.other.between(from, to, (at, _to, mark) => {
      marks.push({ at, mark });
    });
    effects.push(restored.of({ from, to, marks }));
  });
  return effects;
});

/** Keeps the endings of `text`, what the editor's document starts with. */
export const lineEndings = (text: string) => [field.init(() => endingsOf(text)), undone];

/** The document as its file holds it: what to save. */
export function fileText(state: EditorState): string {
  const endings = state.field(field, false);
  if (!endings) return state.doc.toString();
  const { doc } = state;
  if (!endings.other.size) return doc.sliceString(0, doc.length, endings.usual);
  const mark = endings.other.iter();
  let out = "";
  let at = 0;
  let line = 0;
  for (const text of doc.iterLines()) {
    out += text;
    at += text.length;
    if (++line === doc.lines) break;
    while (mark.value && mark.from < at) mark.next();
    out += mark.value && mark.from === at ? mark.value.as : endings.usual;
    at++;
  }
  return out;
}

/** The effect that takes the endings of `text`, for a text that came from elsewhere. */
export const endingsFrom = (text: string) => taken.of(endingsOf(text));
