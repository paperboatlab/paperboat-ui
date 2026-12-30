// The floating search (REBRAND "Floating search"): one component for command search (Ctrl+K, top
// centre, over everything). A field, the results under headings that say what they are, the heading with the best row
// first (Tab shows the highlighted row's heading alone), the word that found a row beside its name, the selected row
// tinted, one line of help of one height (what it does, its menu, its drawing), and a fixed key footer with Enter's
// word for the row. What can't run stays where it fits, greyed, with why and the missing step under it; the guide is
// the last row (panel.ts). Esc closes; focus returns. Given `at`, it is quick add: the same search floating at the
// cursor (no scrim). Given `line`, it opens on a line of text (an editor's "/" menu): under the line, its field
// touching it and the list growing down; or, with no room below, above it, the field at the bottom touching the line
// and the list over it, read bottom to top (the best match next to the field), so a changing result count never moves
// the field.
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useDismiss, useFocusReturn } from "../dialogs/dismiss.tsx";
import { useModal } from "../dialogs/modal.ts";
import { useHelpId } from "../help/HelpScope.tsx";
import { describe } from "./keys.ts";
import { countsAsUsed, enterWord, hasHelp, helpText, panelRows, type PanelRow, type Picked } from "./panel.ts";
import { fold } from "./searchEngine.ts";
import { findItems, indexJob, itemWords, marksIn } from "./searchList.ts";
import { keepUse, usedLately, usesOf } from "./used.ts";
import { commandsHeld } from "../menus/holdKeys.ts";
import { Icon } from "../icons/Icon.tsx";
import { hasTile, TileMark } from "../icons/TileMark.tsx";
import { pageZoom } from "../theme/scale.ts";
import type { IconName } from "../icons/iconSet.ts";
import { composing } from "../controls/composing.ts";

export type SearchItem = {
  id: string;
  label: string;
  /** Other words it is found by, and one sentence that says what it does (the kit's commands have theirs by id). */
  alias?: readonly string[];
  description?: string;
  /** Its heading: what the row is (Commands, Blocks, Parts, Files…, or `NOT_INSTALLED`). */
  group: string;
  /** Drawn before the group's name in its head: a guide's mark (the reader's search across guides). */
  groupGlyph?: ReactNode;
  /** At the right of the group's head: a guide's version. */
  groupMeta?: string;
  icon?: IconName;
  /** Drawn instead of `icon`: an app's mark (Switch app…). */
  glyph?: ReactNode;
  /** The app whose mark is drawn, by its manifest name; `icon` for one the kit has no mark for. */
  mark?: string;
  /** Small text after the label (a usage, a path). */
  detail?: string;
  shortcut?: string;
  scope?: string;
  disabled?: boolean;
  why?: string;
  /** What has to be picked for it (`Command.on`: "block"): while that is `picked`, it is listed first. */
  on?: readonly string[];
  /** The id of the row that must run before this one can (`Command.first`): listed under it while it can't run. */
  first?: string;
  /** The menu it is in, by its name: the line of help says it. */
  menu?: string;
  /** What Enter does with it where its word doesn't say all, in the line of help: "Installs the package control". */
  note?: string;
  /** How near it is: 3 this app (without it), 2 this hub, 1 installed, 0 not installed. Of rows that fit as well, the
   *  nearer comes first. */
  near?: number;
  /** Its drawing in the line of help (a block as on the canvas), made for the highlighted row only. */
  drawing?: () => ReactNode;
  /** The word beside Enter, where its heading's word doesn't fit. */
  action?: string;
  run: () => void;
};

function Marked({ text, at }: { text: string; at: number[] }) {
  if (!at.length) return <>{text}</>;
  const on = new Set(at);
  const parts: { s: string; m: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const m = on.has(i);
    if (parts.length && parts[parts.length - 1].m === m) parts[parts.length - 1].s += text[i];
    else parts.push({ s: text[i], m });
  }
  return <>{parts.map((p, i) => (p.m ? <mark key={i}>{p.s}</mark> : <span key={i}>{p.s}</span>))}</>;
}

/** A line of text the search opens on, in the viewport: its top and bottom, the text's left edge, and the bottom
 *  of the room it may take (a pane's bottom; the window's when not given). */
export type SearchLine = { top: number; bottom: number; left: number; limit?: number };
/** 4 px between the line and the box, either side. */
export const LINE_GAP = 4;
/** Under the line when the box fits below it; above when it doesn't and there is more room above. `room` is that
 *  side's height: a box taller than it is capped to it (its list scrolls), so it never runs past the window. All in
 *  the screen's pixels (rects, the window). */
export function lineSide(
  line: SearchLine,
  height: number,
  viewport: number,
): { side: "below" | "above"; room: number } {
  const below = Math.min(line.limit ?? viewport, viewport) - line.bottom - LINE_GAP - 8,
    above = line.top - LINE_GAP - 8;
  return height <= below || below >= above ? { side: "below", room: below } : { side: "above", room: above };
}

export function Search({
  items,
  scopes = [],
  placeholder = "What do you want to do?",
  at,
  line,
  action,
  extra,
  footer,
  limit,
  empty,
  grouped,
  picked,
  app,
  start,
  guide,
  onClose,
}: {
  items: SearchItem[];
  /** What the list says when it has nothing at all and nothing is typed (why it is empty), for "Nothing matches". */
  empty?: ReactNode;
  /** Where to look, as tabs, where that is a choice of its own (the reader: all guides or this one); the first shows
   *  everything. */
  scopes?: string[];
  placeholder?: string;
  /** Quick add: where it floats (the cursor, in the viewport); no scrim. */
  at?: { x: number; y: number };
  /** Opens on this line (below it, or above it with the list read upward); no scrim. */
  line?: SearchLine;
  /** What Enter does here ("add here"); without it each row's heading says. */
  action?: string;
  /** Rows for what is typed, after the results (a picker's Create “…” when nothing has that name; the pages whose
   *  text holds it), given the scope chosen. */
  extra?: (query: string, scope: string | undefined) => SearchItem[];
  /** What Enter will do with the selected result, in the line of help (a splice into a wire, or why it can't): in
   *  place of its sentence when it gives something. */
  footer?: (selected: SearchItem | undefined) => ReactNode;
  /** At most this many results (a library's thousands of classes): the best ones. */
  limit?: number;
  /** The groups stay in the order they first come (the items', then `extra`'s), the best match first within each
   *  (the reader's search across guides: this guide's results, then the others'). */
  grouped?: boolean;
  /** What is picked in the app. With nothing typed the rows made for it (`on`) that can run come first, under
   *  "For Gain"; typed, they come first among rows that fit as well. */
  picked?: Picked;
  /** The app's name ("simplicial"): what is chosen here is kept in this browser for it (used.ts; nothing of the hub's
   *  is). With nothing typed the most used comes next, under "Lately"; typed, it goes first among rows that fit as well. */
  app?: string;
  /** With nothing typed: these rows, by id, under "First steps", in place of the whole list. */
  start?: readonly string[];
  /** The app's guide: the last row of what is typed looks for it there. */
  guide?: (query: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState(scopes[0]);
  const [only, setOnly] = useState<string>(); // the one heading shown (Tab)
  const [sel, setSel] = useState(0);
  const [lately] = useState(() => (app ? usedLately(usesOf(app), Date.now(), picked?.kind) : undefined));
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const byKey = useRef(false); // the selection moved by the keyboard: it is scrolled into view
  const helpId = useHelpId(); // a HelpScope around it: F1 opens its page in the docs
  // the side is chosen once, as it opens with every result shown (its tallest): filtering never moves the field
  // measured on screen and set in the page's own px: at interface scale <html> has CSS zoom (pageZoom), which a
  // fixed box's offsets are multiplied by
  const z = pageZoom();
  const [place, setPlace] = useState<{ side: "below" | "above"; room?: number }>({ side: "below" });
  useLayoutEffect(() => {
    if (!line || !box.current) return;
    const tall = box.current.scrollHeight * z,
      p = lineSide(line, tall, window.innerHeight);
    setPlace({ side: p.side, room: tall > p.room ? p.room / z : undefined });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const side = place.side;
  const up = !!line && side === "above";
  useDismiss(box, () => onClose());
  useFocusReturn();
  // over the dimmed window it is a dialog like the others: the app's keys wait, F5 runs nothing (paperboat-ui#442).
  // Floating at the cursor or on a line, it is a menu
  const floats = !!(at || line);
  const floating = useRef<HTMLElement>(null);
  useModal(floats ? floating : box);

  const inScope = useMemo(
    () => items.filter((it) => !scope || scope === scopes[0] || it.scope === scope),
    [items, scope, scopes[0]],
  );
  // the index is made once the box is drawn, or at the first letter if that comes sooner, and again only when what it
  // reads changes: a parent may make the same items anew at any render. A long list's is made in slices behind the box,
  // which takes each key meanwhile
  const words = useMemo(() => itemWords(inScope), [inScope]);
  const typed = !!fold(query);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDrawn(true));
    return () => clearTimeout(t);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `words` is what the index reads of `inScope`
  const job = useMemo(() => (typed || drawn ? indexJob(words, inScope) : undefined), [words, typed || drawn]);
  const [, setMade] = useState(0);
  const index = job?.made;
  useEffect(() => (index ? undefined : job?.behind(() => setMade((n) => n + 1))), [job, index]);

  const rowsFor = (made: typeof index) =>
    panelRows({
      items: inScope,
      found:
        typed && made
          ? findItems(made, inScope, query, { limit: limit ?? 50, only, kind: picked?.kind, lately })
          : undefined,
      more: (extra?.(query, scope) ?? []).map((it) => ({ it, at: grouped ? marksIn(it.label, query) : [] })),
      only,
      picked,
      lately,
      start,
      limit,
      grouped,
      ordered: floats,
      guide: guide && {
        id: "search.guide",
        label: `Look for “${query.trim()}” in the guide`,
        group: "Help",
        icon: "question",
        action: "look",
        run: () => guide(query.trim()),
      },
    });
  // typed while the rows are still being indexed: what stood there stays until they are
  const stood = useRef<PanelRow[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: what `rowsFor` reads
  const rows = useMemo(
    () => (typed && !index ? stood.current : rowsFor(index)),
    [index, typed, inScope, query, scope, only, extra, picked, lately, start, limit, grouped, floats, guide],
  );
  stood.current = rows;
  // What a key acts on: the rows for what is typed. While those drawn still are older ones (typed before the index was
  // made, or made since and not drawn yet), they are made now
  const forTyped = () => (typed && job && !index ? rowsFor(job.finish()) : rows);
  const selected = rows[sel]?.it;
  const preview = footer?.(selected);
  const helped = useMemo(() => hasHelp(inScope), [inScope]) || !!footer;

  // one moved to by the keyboard is scrolled to, its heading with it; a new list starts at its top
  useLayoutEffect(() => {
    if (byKey.current)
      list.current?.querySelector('[aria-selected="true"]')?.parentElement?.scrollIntoView?.({ block: "nearest" });
    byKey.current = false;
  }, [sel]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: what makes it a new list
  useLayoutEffect(() => {
    if (list.current && !up) list.current.scrollTop = 0;
  }, [query, only, scope]);

  // a heading never stands last: it shows once half of the row under it does. Hidden, not taken out: nothing moves
  const heads = () => {
    const l = list.current;
    if (!l) return;
    const end = l.getBoundingClientRect().bottom;
    for (const h of l.querySelectorAll<HTMLElement>(".search-group")) {
      const row = h.parentElement?.querySelector('[role="option"]')?.getBoundingClientRect();
      h.style.visibility = row && row.top + row.height / 2 > end ? "hidden" : "";
    }
  };
  useLayoutEffect(heads); // after the scrolls above: any render may bring other rows
  // biome-ignore lint/correctness/useExhaustiveDependencies: `heads` reads only the list
  useEffect(() => {
    if (!list.current || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(heads); // a shorter window, a shorter list
    ro.observe(list.current);
    return () => ro.disconnect();
  }, []);

  const run = (r: PanelRow | undefined) => {
    if (!r || r.it.disabled || commandsHeld()) return;
    onClose();
    // before it runs, as it may leave the page
    if (app && countsAsUsed(r.it) && items.includes(r.it))
      keepUse(app, { id: r.it.id, at: Date.now(), on: picked?.kind });
    r.it.run();
  };
  const show = (heading: string | undefined) => {
    setOnly(heading);
    setSel(0);
  };
  const onKey = (e: KeyboardEvent) => {
    if (composing(e)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const d = (e.key === "ArrowDown" ? 1 : -1) * (up ? -1 : 1); // read upward: Up goes to the next result
      byKey.current = true;
      const n = forTyped().length;
      setSel((s) => (n ? (s + d + n) % n : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(forTyped()[sel]);
    } else if (e.key === "Tab") {
      e.preventDefault();
      if (scopes.length > 1) {
        const i = scopes.indexOf(scope ?? scopes[0]);
        setScope(scopes[(i + (e.shiftKey ? -1 : 1) + scopes.length) % scopes.length]);
        setSel(0);
      } else if (only) show(undefined);
      else {
        const on = forTyped()[sel]?.it;
        if (on) show(on.group);
      }
    } else if (e.key === "Backspace" && !query && only) {
      e.preventDefault();
      show(undefined);
    }
  };

  const narrowed = only ?? (scope !== scopes[0] ? scope : undefined);
  const headings = new Set(rows.map((r) => r.group)).size;
  const style = line
    ? ({
        "--search-x": `${line.left / z}px`,
        "--search-y": `${(line.bottom + LINE_GAP) / z}px`,
        "--search-b": `${(window.innerHeight - line.top + LINE_GAP) / z}px`,
        ...(place.room !== undefined ? { "--search-room": `${place.room}px` } : {}),
      } as CSSProperties)
    : at
      ? ({ "--search-x": `${at.x / z}px`, "--search-y": `${at.y / z}px` } as CSSProperties)
      : undefined;
  return (
    <div className={`search${floats ? " at" : ""}${line ? ` line ${side}` : ""}`} data-own-keys style={style}>
      {!floats && <div className="search-scrim" />}
      <div
        ref={box}
        className={`search-box${helped ? " helped" : ""}`}
        role="dialog"
        aria-label="Search"
        aria-modal={!floats || undefined}
        data-search=""
        data-help={helpId}
      >
        <label className="search-field">
          <Icon name="search" />
          <input
            autoFocus
            value={query}
            placeholder={placeholder}
            onChange={(e) => {
              setQuery(e.target.value);
              setSel(0);
            }}
            onKeyDown={onKey}
            role="combobox"
            aria-expanded="true"
            aria-controls="pb-search-list"
            aria-activedescendant={rows[sel] ? `pb-search-${rows[sel].id}` : undefined}
          />
          {narrowed && <span className="search-scope">{narrowed}</span>}
        </label>
        {scopes.length > 1 && (
          <div className="tabs" role="tablist" aria-label="Scope" style={{ height: 34 }}>
            {scopes.map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={s === scope}
                tabIndex={-1}
                onClick={() => {
                  setScope(s);
                  setSel(0);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <div ref={list} className="search-list" id="pb-search-list" role="listbox" onScroll={heads}>
          {rows.length === 0 && (
            <div className="search-empty">
              {empty && !query && !items.length ? empty : <>Nothing matches “{query}”</>}
            </div>
          )}
          {rows.map((r, n) => {
            // a group's label sits over its rows as read: over the first one, or, read upward, over the last
            const next = rows[up ? n + 1 : n - 1];
            const head = !only && next?.group !== r.group ? r.group : "";
            return (
              <div key={r.id}>
                {head && (
                  <div className="search-group">
                    {r.it.groupGlyph}
                    {head}
                    {r.it.groupMeta && <span className="search-group-meta">{r.it.groupMeta}</span>}
                  </div>
                )}
                {!r.group && <hr />}
                <div
                  id={`pb-search-${r.id}`}
                  className={`search-row${r.it.disabled ? " unavailable" : ""}`}
                  role="option"
                  aria-selected={n === sel}
                  aria-disabled={r.it.disabled || undefined}
                  title={r.it.disabled ? r.it.why : undefined}
                  onMouseMove={() => {
                    byKey.current = false;
                    setSel(n);
                  }}
                  onClick={() => run(r)}
                >
                  <span className="search-icon">
                    {r.it.glyph ??
                      (r.it.mark && hasTile(r.it.mark) ? (
                        <TileMark app={r.it.mark} />
                      ) : (
                        r.it.icon && <Icon name={r.it.icon} />
                      ))}
                  </span>
                  <span>
                    {r.step && <span className="search-step">First: </span>}
                    <Marked text={r.it.label} at={r.at} />
                    {r.word ? (
                      <small>
                        <mark>{r.word}</mark>
                      </small>
                    ) : (
                      r.it.detail && r.it.detail !== r.it.menu && <small>{r.it.detail}</small>
                    )}
                  </span>
                  {r.it.shortcut ? <kbd className="kbd">{describe(r.it.shortcut)}</kbd> : <span />}
                </div>
              </div>
            );
          })}
        </div>
        {helped && (
          <div className="search-help">
            <div aria-live="polite">
              {preview !== undefined && preview !== null && preview !== false ? (
                <div className="search-preview">{preview}</div>
              ) : (
                selected && helpText(selected) && <p>{helpText(selected)}</p>
              )}
              {selected && (selected.note || selected.menu) && (
                <p className="search-help-menu">{selected.note ?? `${selected.menu} menu`}</p>
              )}
            </div>
            {selected?.drawing && (
              <div className="search-help-drawing" aria-hidden="true">
                {selected.drawing()}
              </div>
            )}
          </div>
        )}
        <div className="search-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> <span className="search-move">move</span>
          </span>
          {selected && !selected.disabled && (
            <span>
              <kbd>Enter</kbd> {enterWord(selected, action)}
            </span>
          )}
          {scopes.length > 1 ? (
            <span>
              <kbd>Tab</kbd> scope
            </span>
          ) : (
            (only || (typed && selected && headings > 1)) && (
              <span className="search-tab">
                <kbd>Tab</kbd> {only ? "everything" : `only: ${selected!.group}`}
              </span>
            )
          )}
          <span>
            <kbd>Esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}
