// Undo in Files (the hub's Undo history note, paperboat-ui#205). Every tree action is a step on a stack, one per
// window: create, copy (Duplicate), move (rename, drag) and Move to trash. Undo and redo are made of three server
// operations the app gives (`FileOps`: move, trash, restore), and the server checks the disk before each: a file in
// the way stops it with nothing changed, a file gone drops the step, a file changed since still goes to the trash
// (never lost) with a warning. The kit names the steps, keeps the stack and words the toasts.
import { useEffect, useMemo, useReducer } from "react";
import type { MenuEntry } from "../menus/Menu.tsx";
import { nextToastId, type ToastNews } from "../feedback/toastModel.ts";
import { kitToast } from "../feedback/catalogue.ts";

/** What a step left behind, as the server stamps it (a file's size and time, a folder's entries); opaque here. */
export type Stamp = unknown;

/** Something a step made (a new file, a copy): where it is, its stamp, and its trash id while undone. */
export type Made = { path: string; expect?: Stamp; trash?: string };
export type Moved = { from: string; to: string; expect?: Stamp };
/** `expect`: the stamp its restore left (an undo), so a redo is checked like any step. */
export type Trashed = { path: string; id: string; expect?: Stamp };

export type FileStep =
  /** A new file or folder; `added`: what a drop brought in (drop.ts), in its words: what, and into which folder. */
  | { kind: "create"; items: Made[]; added?: { what: string; where: string } }
  /** A copy (Duplicate, Copy to workspace) of `of`. */
  | { kind: "copy"; items: Made[]; of?: string }
  /** What the server carried besides (Malachite: a note's diagrams moved with it, copies of shared ones) is undone too. */
  | { kind: "move"; items: Moved[]; carried?: { moved?: Moved[]; copied?: Made[] } }
  | { kind: "trash"; items: Trashed[] }
  /** A step the app runs itself (Articula's class rename: not a file move), named by `label` ("rename of Tank"). */
  | {
      kind: "custom";
      label: string;
      undo: () => Promise<void>;
      redo: () => Promise<void>;
      /** Its toasts' own words, done and undone ("Set the icon of Literature"); else "Done: <label>". */
      done?: string;
      undone?: string;
    };

/** Why the server refused: something is in the way (the step stays, to try again), the file or its trash entry is
 *  gone (the step is dropped), or the server's usual refusal (a read-only folder, inside `.paperboat/`). */
export type FileOpReason = "taken" | "missing" | "trash-gone" | "refused";

/** The app's three operations, each checked against the disk by its server. A refusal throws an error whose
 *  `reason` is a `FileOpReason` and whose message says why in words ("src/fit.jl is there now"). */
export type FileOps = {
  move(
    from: string,
    to: string,
    expect?: Stamp,
  ): Promise<{ expect?: Stamp; changed?: boolean; carried?: { moved?: Moved[]; copied?: Made[] } } | void>;
  trash(path: string, expect?: Stamp): Promise<{ id: string; path: string; changed?: boolean }>;
  /** Back to `to` (or beside it as "name (restored)" when it is taken); missing folders are made again. */
  restore(id: string, to: string): Promise<{ path: string; expect?: Stamp }>;
};

/** What follows a step once it has run: tabs, the kept editor states (`DocStates.rename`, `drop`), the tree. */
export type FileFollow = {
  moved?: (from: string, to: string) => void;
  trashed?: (path: string) => void;
  restored?: (path: string) => void;
  /** After every undo or redo, whatever it did (the app reloads its tree). */
  done?: () => void;
};

export type FileHistoryOptions = {
  /** Shows a toast, or updates the one with the same `id` (the app's `useToasts().show`): a step's toast turns into
   *  what happened to it. */
  show?: (news: ToastNews & { id?: number }) => unknown;
  follow?: FileFollow;
  /** Steps kept; the oldest goes past it. */
  depth?: number;
  /** Before a step runs: save an open file with unsaved changes (the app's flush). */
  before?: () => Promise<void> | void;
};

export const FILE_STEPS = 50;

const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
/** A folder as the toasts write it: "models/", "the root". */
const where = (p: string) => (dirOf(p) ? `${dirOf(p)}/` : "the root");
const count = (n: number, what = "file") => `${n} ${what}${n === 1 ? "" : "s"}`;

// Rows deleted together (the tree's Delete with several chosen, paperboat-ui#440), or dragged together (#476), are one
// step, with one toast whose Undo brings them all back. An app still moves one entry at a time and records a step for
// each: the tree says which rows go together, and the stack joins their steps as they come.
type Joinable = FileStep & { kind: "trash" | "move" };
let together: { kind: Joinable["kind"]; rows: Set<string>; step?: Joinable; until: number } | null = null;

const gather = (kind: Joinable["kind"], rows: readonly string[], now: number) => {
  together = rows.length > 1 ? { kind, rows: new Set(rows), until: now + 60_000 } : null;
};
/** The rows about to go to the trash at once; fewer than two end it. */
export const trashTogether = (rows: readonly string[], now = Date.now()) => gather("trash", rows, now);
/** The rows about to move at once; fewer than two end it. */
export const moveTogether = (rows: readonly string[], now = Date.now()) => gather("move", rows, now);

type Carried = (FileStep & { kind: "move" })["carried"];
/** What two moves carried besides, as one. */
const both = (a: Carried, b: Carried): Carried =>
  a && b
    ? { moved: [...(a.moved ?? []), ...(b.moved ?? [])], copied: [...(a.copied ?? []), ...(b.copied ?? [])] }
    : (a ?? b);

/** A tree row's path and a step's: the same, or the row's from the disk's root (Articula) and the step's from the
 *  folder's. */
const sameFile = (row: string, path: string) =>
  row === path || (/^([a-z]:)?[\\/]/i.test(row) && row.replaceAll("\\", "/").endsWith(`/${path}`));

/** The step's subject: one file's name, or "3 files" ("3 items" for a move and the trash, which take folders too). */
function subject(step: FileStep) {
  if (step.kind === "custom") return step.label;
  if (step.kind === "create" && step.added) return step.added.what;
  const paths = step.kind === "move" ? step.items.map((m) => m.from) : step.items.map((m) => m.path);
  const what = step.kind === "move" || step.kind === "trash" ? "item" : "file";
  return paths.length === 1 ? nameOf(paths[0]) : count(paths.length, what);
}
const isRename = (step: FileStep) => step.kind === "move" && step.items.every((m) => dirOf(m.from) === dirOf(m.to));

/** What Undo and Redo would do, in words: "move of fit.jl", "rename of plot.jl", "move to trash". */
export function stepLabel(step: FileStep): string {
  switch (step.kind) {
    case "custom":
      return step.label;
    case "trash":
      return "move to trash";
    case "move":
      return `${isRename(step) ? "rename" : "move"} of ${subject(step)}`;
    case "copy":
      return `duplicate of ${step.of ? nameOf(step.of) : subject(step)}`;
    case "create":
      return `${step.added ? "adding" : "new"} ${subject(step)}`;
  }
}

/** The toast for a step just done (or redone; `changed`: a redo of Move to trash found it changed since the undo). */
function doneNews(step: FileStep, changed = false): ToastNews {
  switch (step.kind) {
    case "custom":
      return { ...kitToast("kit.msg.step-done", { step: step.label }), ...(step.done ? { title: step.done } : {}) };
    case "trash":
      if (changed) return kitToast("kit.msg.trashed-changed", { what: subject(step), since: "the undo" });
      return kitToast("kit.msg.trashed", {
        what: subject(step),
        where: step.items.length === 1 ? where(step.items[0].path) : null,
      });
    case "move": {
      const one = step.items[0];
      if (isRename(step) && step.items.length === 1)
        return kitToast("kit.msg.renamed", { from: nameOf(one.from), to: nameOf(one.to) });
      return kitToast("kit.msg.moved", {
        what: subject(step),
        where: where(one.to),
        from: step.items.length === 1 ? one.from : null,
      });
    }
    case "copy":
      return kitToast("kit.msg.duplicated", {
        what: step.of ? nameOf(step.of) : subject(step),
        name: step.items.length === 1 ? nameOf(step.items[0].path) : null,
      });
    case "create":
      if (step.added) return kitToast("kit.msg.added", step.added);
      return kitToast("kit.msg.created", {
        what: subject(step),
        where: step.items.length === 1 ? where(step.items[0].path) : null,
      });
  }
}

/** The toast for a step just undone. */
function undoneNews(step: FileStep, changed: boolean): ToastNews {
  switch (step.kind) {
    case "custom":
      return {
        ...kitToast("kit.msg.step-undone", { step: step.label }),
        ...(step.undone ? { title: step.undone } : {}),
      };
    case "trash":
      return kitToast("kit.msg.restored", {
        what: subject(step),
        where: step.items.length === 1 ? where(step.items[0].path) : null,
      });
    case "move": {
      const one = step.items[0];
      if (isRename(step) && step.items.length === 1)
        return kitToast("kit.msg.renamed-back", { to: nameOf(one.to), from: nameOf(one.from) });
      const oneFolder = step.items.every((m) => dirOf(m.from) === dirOf(one.from));
      return kitToast("kit.msg.moved-back", {
        what: subject(step),
        where: oneFolder ? where(one.from) : "their folders",
      });
    }
    case "copy":
    case "create": {
      const since = step.kind === "copy" ? "the copy" : step.added ? "it was added" : "it was made";
      return changed
        ? kitToast("kit.msg.trashed-changed", { what: subject(step), since })
        : kitToast("kit.msg.trashed-undo", { what: subject(step) });
    }
  }
}

const failVerb = (step: FileStep) =>
  step.kind === "custom"
    ? step.label
    : step.kind === "trash"
      ? "move to trash"
      : step.kind === "move"
        ? isRename(step)
          ? "rename"
          : "move"
        : step.kind === "copy"
          ? "duplicate"
          : step.kind === "create" && step.added
            ? "add"
            : "new file";

/** The stack of one window. `useFileHistory` holds one for a component; this is it without React. */
export class FileHistory {
  private past: FileStep[] = [];
  private future: FileStep[] = [];
  private running: Promise<void> = Promise.resolve();
  private listeners = new Set<() => void>();

  ops: FileOps;
  options: FileHistoryOptions;

  constructor(ops: FileOps, options: FileHistoryOptions = {}) {
    this.ops = ops;
    this.options = options;
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  /** Steps that can be undone. */
  get size() {
    return this.past.length;
  }

  /** "Undo move of fit.jl" and "Redo move of fit.jl", or undefined when there is nothing. */
  label(): { undo?: string; redo?: string } {
    const u = this.past.at(-1),
      r = this.future.at(-1);
    return { undo: u && `Undo ${stepLabel(u)}`, redo: r && `Redo ${stepLabel(r)}` };
  }

  /** Records an action just done; a new action clears the redo side. Returns the step (for `toast`). */
  record<S extends FileStep>(step: S): S {
    if (this.join(step)) return step;
    this.past = [...this.past, step].slice(-(this.options.depth ?? FILE_STEPS));
    this.future = [];
    this.changed();
    return step;
  }

  /** Takes a step off the stacks without running it: it was recorded as the change was made, and the change never
   *  happened (the server refused the write). A run of it that is under way says nothing and keeps nothing. */
  drop(step: FileStep) {
    this.dropped.add(step);
    this.remove(step);
    this.changed();
  }
  private dropped = new WeakSet<FileStep>();

  // the steps joined into an earlier one: their toast is that one's
  private joined = new WeakMap<FileStep, FileStep>();

  /** A step of rows deleted or moved together: the first is recorded as usual, the rest go into it (true). Any other
   *  step ends the group, which an app that cancels its question leaves open. A rename is never of one. */
  private join(step: FileStep) {
    const group = together;
    if (!group) return false;
    const paths =
      step.kind === "trash"
        ? step.items.map((t) => t.path)
        : step.kind === "move" && !isRename(step)
          ? step.items.map((m) => m.from)
          : [];
    const rows = paths.map((path) => [...group.rows].find((row) => sameFile(row, path)));
    const ofIt = paths.length && !rows.includes(undefined) && Date.now() <= group.until;
    if (!ofIt || (step.kind !== "trash" && step.kind !== "move") || step.kind !== group.kind) {
      together = null;
      return false;
    }
    for (const row of rows) group.rows.delete(row!);
    const into = group.step;
    if (!into || into !== this.past.at(-1) || this.future.length) {
      group.step = step;
      return false;
    }
    if (into.kind === "trash" && step.kind === "trash") into.items.push(...step.items);
    else if (into.kind === "move" && step.kind === "move") {
      into.items.push(...step.items);
      into.carried = both(into.carried, step.carried);
    }
    this.joined.set(step, into);
    this.changed();
    return true;
  }

  /** The toast for an action just done, with an Undo key that always undoes this step. Its `id` is the step's: an
   *  undo or redo from the keys (Ctrl Z) later updates that toast in place. `id`: the toast the step's news takes the
   *  place of (the one that showed its progress), and keeps. */
  toast(recorded: FileStep, id?: number): ToastNews & { id: number } {
    const step = this.joined.get(recorded) ?? recorded;
    if (id !== undefined) this.ids.set(step, id);
    return {
      ...doneNews(step),
      id: this.idOf(step),
      actions: [{ label: "Undo", run: () => this.fromToast(step, false) }],
    };
  }

  /** A toast's own key: that toast leaves (using a key dismisses it), so what happens is a toast of its own. */
  private fromToast(step: FileStep, redo: boolean) {
    this.ids.delete(step);
    void (redo ? this.redoStep(step) : this.undoStep(step));
  }

  private ids = new WeakMap<FileStep, number>();
  private idOf(step: FileStep) {
    let id = this.ids.get(step);
    if (id === undefined) {
      id = nextToastId();
      this.ids.set(step, id);
    }
    return id;
  }

  undo() {
    const s = this.past.at(-1);
    return s ? this.undoStep(s) : Promise.resolve();
  }
  redo() {
    const s = this.future.at(-1);
    return s ? this.redoStep(s) : Promise.resolve();
  }

  /** Undoes `step` (the last one, or the one a toast offers). */
  undoStep(step: FileStep) {
    return this.queue(() => this.run(step, false));
  }
  redoStep(step: FileStep) {
    return this.queue(() => this.run(step, true));
  }

  /** Resolves once the steps asked for have run. */
  idle() {
    return this.running;
  }

  /** Changes when the stack is cleared: a job begun before (a long drop) is no step of what is open now. */
  era = 0;

  /** Another folder or hub: the stack starts empty. */
  clear() {
    this.era++;
    this.past = [];
    this.future = [];
    this.changed();
  }

  subscribe(f: () => void) {
    this.listeners.add(f);
    return () => {
      this.listeners.delete(f);
    };
  }

  private changed() {
    for (const f of this.listeners) f();
  }

  private queue(f: () => Promise<void>) {
    this.running = this.running.then(f, f);
    return this.running;
  }

  private async run(step: FileStep, redo: boolean) {
    const from = redo ? this.future : this.past;
    if (!from.includes(step)) return; // already undone (a second press of the toast's key)
    if (together?.step === step) together = null; // what comes now is its own step
    const { show, follow, before } = this.options;
    await before?.();
    // each operation done pushes its opposite: a refusal partway puts them back, so a refusal changes nothing
    const done: Back[] = [];
    let changed = false;
    try {
      changed = redo ? await this.forward(step, done) : await this.back(step, done);
    } catch (e) {
      if (this.dropped.has(step)) return void follow?.done?.();
      const reason = (e as { reason?: FileOpReason }).reason;
      const why = e instanceof Error ? e.message : String(e);
      let whole = true;
      for (const b of done.reverse()) {
        try {
          await b();
        } catch {
          whole = false;
        }
      }
      // "nothing changed" only when the server said why (a FileOpReason) and all that ran was put back
      const tail = !whole ? " · part of it was done" : reason ? " · nothing changed" : "";
      show?.(
        kitToast("kit.msg.step-failed", {
          undo: redo ? "redo" : "undo",
          step: failVerb(step),
          error: why,
          after: tail,
        }),
      );
      if (!whole || reason === "missing" || reason === "trash-gone") {
        this.remove(step);
        this.changed();
      }
      follow?.done?.();
      return;
    }
    if (this.dropped.has(step)) return void follow?.done?.();
    this.remove(step);
    if (redo) this.past.push(step);
    else this.future.push(step);
    this.changed();
    follow?.done?.();
    const news = redo ? doneNews(step, changed) : undoneNews(step, changed);
    show?.({
      ...news,
      id: this.idOf(step),
      actions: [
        redo
          ? { label: "Undo", run: () => this.fromToast(step, false) }
          : { label: "Redo", run: () => this.fromToast(step, true) },
      ],
    });
  }

  private remove(step: FileStep) {
    this.past = this.past.filter((s) => s !== step);
    this.future = this.future.filter((s) => s !== step);
  }

  /** Undo: returns whether something had changed since (the warning). Pushes onto `done` how to put back each
   *  operation it ran. */
  private async back(step: FileStep, done: Back[]): Promise<boolean> {
    const { ops } = this,
      f = this.options.follow;
    let changed = false;
    switch (step.kind) {
      case "custom":
        await step.undo();
        break;
      case "create":
      case "copy":
        for (const m of [...step.items].reverse()) {
          const r = await ops.trash(m.path, m.expect),
            was = m.path;
          m.trash = r.id;
          changed ||= !!r.changed;
          f?.trashed?.(was);
          done.push(async () => {
            const x = await ops.restore(r.id, was);
            m.path = x.path;
            m.expect = x.expect;
            m.trash = undefined;
            f?.restored?.(x.path);
          });
        }
        break;
      case "move":
        for (const c of [...(step.carried?.copied ?? [])].reverse()) {
          const r = await ops.trash(c.path, c.expect),
            was = c.path;
          c.trash = r.id;
          done.push(async () => {
            const x = await ops.restore(r.id, was);
            c.path = x.path;
            c.expect = x.expect;
            c.trash = undefined;
          });
        }
        for (const c of [...(step.carried?.moved ?? [])].reverse()) {
          const r = await ops.move(c.to, c.from, c.expect),
            had = c.expect;
          done.push(async () => {
            const x = await ops.move(c.from, c.to, r ? r.expect : undefined);
            c.expect = x ? x.expect : had;
          });
        }
        for (const m of [...step.items].reverse()) {
          const had = m.expect,
            r = await ops.move(m.to, m.from, m.expect);
          m.expect = r ? r.expect : undefined;
          f?.moved?.(m.to, m.from);
          done.push(async () => {
            const x = await ops.move(m.from, m.to, m.expect);
            m.expect = x ? x.expect : had;
            f?.moved?.(m.from, m.to);
          });
        }
        break;
      case "trash":
        for (const t of [...step.items].reverse()) {
          const was = { path: t.path, id: t.id },
            r = await ops.restore(t.id, t.path);
          t.path = r.path;
          t.expect = r.expect;
          f?.restored?.(r.path);
          done.push(async () => {
            const x = await ops.trash(r.path, r.expect);
            t.id = x.id;
            t.path = was.path;
            t.expect = undefined;
            f?.trashed?.(r.path);
          });
        }
        break;
    }
    return changed;
  }

  /** Redo: returns whether something had changed since the undo (a trash step's warning). */
  private async forward(step: FileStep, done: Back[]): Promise<boolean> {
    const { ops } = this,
      f = this.options.follow;
    let changed = false;
    switch (step.kind) {
      case "custom":
        await step.redo();
        break;
      case "create":
      case "copy":
        for (const m of step.items) {
          if (!m.trash) continue;
          const was = { path: m.path, trash: m.trash },
            r = await ops.restore(m.trash, m.path);
          m.path = r.path;
          m.expect = r.expect;
          m.trash = undefined;
          f?.restored?.(r.path);
          done.push(async () => {
            const x = await ops.trash(r.path, r.expect);
            m.trash = x.id;
            m.path = was.path;
            f?.trashed?.(r.path);
          });
        }
        break;
      case "move": {
        let again: Carried; // what this redo carried, over all its files
        for (const m of step.items) {
          const had = { expect: m.expect, carried: step.carried },
            r = await ops.move(m.from, m.to, m.expect);
          m.expect = r ? r.expect : undefined;
          if (r?.carried) step.carried = again = both(again, r.carried); // the server carries again what goes with it
          f?.moved?.(m.from, m.to);
          done.push(async () => {
            // what it carried this time goes back first, then the file
            for (const c of [...(r?.carried?.copied ?? [])].reverse()) await ops.trash(c.path, c.expect);
            for (const c of [...(r?.carried?.moved ?? [])].reverse()) await ops.move(c.to, c.from, c.expect);
            const x = await ops.move(m.to, m.from, m.expect);
            m.expect = x ? x.expect : had.expect;
            step.carried = had.carried;
            f?.moved?.(m.to, m.from);
          });
        }
        break;
      }
      case "trash":
        for (const t of step.items) {
          const was = t.id,
            r = await ops.trash(t.path, t.expect);
          t.id = r.id;
          t.expect = undefined;
          changed ||= !!r.changed;
          f?.trashed?.(t.path);
          done.push(async () => {
            const x = await ops.restore(r.id, t.path);
            t.path = x.path;
            t.expect = x.expect;
            t.id = was;
            f?.restored?.(x.path);
          });
        }
        break;
    }
    return changed;
  }
}

/** How to put back one operation a step ran (a refusal partway). */
type Back = () => Promise<void>;

/** The stack for a window, kept across renders; the component redraws when it changes, and when the focus goes from
 *  Files to an editor or back (`editUndoLabels`, `undoFocus`). `ops` and `options` are read when a step runs, so they
 *  may be new each render. */
export function useFileHistory(ops: FileOps, options: FileHistoryOptions = {}): FileHistory {
  const h = useMemo(() => new FileHistory(ops, options), []); // eslint-disable-line react-hooks/exhaustive-deps
  h.ops = ops;
  h.options = options;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => h.subscribe(redraw), [h]);
  // Edit › Undo says where it acts: drawn again as the focus goes from Files to an editor or back
  useEffect(() => {
    placeChanged.add(redraw);
    const stop = trackUndoFocus();
    return () => {
      placeChanged.delete(redraw);
      stop();
    };
  }, []);
  return h;
}

/** Undo and Redo for a Files menu (Files › ⋯): named by the step, greyed with why. */
export function fileStepMenu(h: FileHistory): MenuEntry[] {
  const l = h.label();
  return [
    {
      id: "files.undo",
      label: l.undo ?? "Undo",
      shortcut: "Ctrl Z",
      disabled: !h.canUndo,
      why: h.canUndo ? undefined : "nothing to undo in Files",
      run: () => {
        void h.undo();
      },
    },
    {
      id: "files.redo",
      label: l.redo ?? "Redo",
      shortcut: "Ctrl Shift Z",
      disabled: !h.canRedo,
      why: h.canRedo ? undefined : "nothing to redo in Files",
      run: () => {
        void h.redo();
      },
    },
  ];
}

// Where the focus was last, Files or an editor: Edit › Undo, Redo and Ctrl K act there and say which.
let lastFocus: "files" | "editor" | null = null;
let tracking = 0;
const placeChanged = new Set<() => void>();
const onFocus = (e: FocusEvent) => {
  const t = e.target as Element | null;
  if (!t || typeof t.closest !== "function") return;
  const was = lastFocus;
  if (t.closest(".files-tree")) lastFocus = "files";
  else if (t.closest(".pb-editor, .cm-editor, .ProseMirror, [contenteditable='true']")) lastFocus = "editor";
  if (lastFocus !== was) for (const changed of placeChanged) changed();
};

/** Starts following the focus (once per page; `useFileHistory` does it). Returns the stop. */
export function trackUndoFocus() {
  if (typeof document === "undefined") return () => {};
  if (tracking++ === 0) document.addEventListener("focusin", onFocus, true);
  return () => {
    if (--tracking === 0) document.removeEventListener("focusin", onFocus, true);
  };
}

/** Where Edit › Undo acts: "files" when the file tree had the focus last, "editor" when an editor had it, else null.
 *  It follows the focus only while something tracks it: a mounted `useFileHistory`, or `trackUndoFocus()`. */
export function undoFocus(): "files" | "editor" | null {
  return lastFocus;
}

/** Edit › Undo and Redo's words, following the focus: Files' step while the tree had it last ("Undo move of fit.jl"),
 *  else the editor's ("Undo typing"). `files`: they act on Files (run `h.undo()`), else on the editor. */
export function editUndoLabels(h: FileHistory): { files: boolean; undo: string; redo: string } {
  if (undoFocus() !== "files") return { files: false, undo: "Undo typing", redo: "Redo typing" };
  const l = h.label();
  return { files: true, undo: l.undo ?? "Undo", redo: l.redo ?? "Redo" };
}
