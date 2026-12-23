// The floating search (REBRAND "Floating search"): one component for command search (Ctrl+K, top
// centre, over everything) and its scopes. A field, scopes as a segmented choice (Tab steps), grouped
// results from the one search (searchList.ts; matched letters in the accent text), the selected row tinted, and a
// fixed key footer. Unavailable commands stay where they fit, greyed, with why. Esc closes; focus returns. Given `at`, it is
// quick add: the same search floating at the cursor (no scrim), its Enter saying what it does (`action`). Given
// `line`, it opens on a line of text (an editor's "/" menu): under the line, its field touching it and the list
// growing down; or, with no room below, above it, the field at the bottom touching the line and the list over it,
// read bottom to top (the best match next to the field), so a changing result count never moves the field. `footer`
// adds a line for the selected result over the keys: what Enter will do with it (quick add's splice into a wire).
import {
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
import { fold } from "./searchEngine.ts";
import { findItems, indexItems, itemWords, marksIn } from "./searchList.ts";
import { commandsHeld } from "../menus/holdKeys.ts";
import { Icon } from "../icons/Icon.tsx";
import { pageZoom } from "../theme/scale.ts";
import type { IconName } from "../icons/iconSet.ts";

export type SearchItem = {
  id: string;
  label: string;
  /** Other words it is found by, and one sentence that says what it does (the kit's commands have theirs by id). */
  alias?: readonly string[];
  description?: string;
  group: string;
  /** Drawn before the group's name in its head: a guide's mark (the reader's search across guides). */
  groupGlyph?: ReactNode;
  /** At the right of the group's head: a guide's version. */
  groupMeta?: string;
  icon?: IconName;
  /** Drawn instead of `icon`: an app's mark (Switch app…). */
  glyph?: ReactNode;
  /** Small text after the label (a usage, a path). */
  detail?: string;
  shortcut?: string;
  scope?: string;
  disabled?: boolean;
  why?: string;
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
  placeholder = "Search commands",
  at,
  line,
  action = "run",
  extra,
  footer,
  limit,
  empty,
  grouped,
  onClose,
}: {
  items: SearchItem[];
  /** What the list says when it has nothing at all and nothing is typed (why it is empty), for "Nothing matches". */
  empty?: ReactNode;
  /** e.g. ["All", "Commands", "Files"]: the first shows everything. */
  scopes?: string[];
  placeholder?: string;
  /** Quick add: where it floats (the cursor, in the viewport); no scrim. */
  at?: { x: number; y: number };
  /** Opens on this line (below it, or above it with the list read upward); no scrim. */
  line?: SearchLine;
  /** What Enter does, in the footer ("run", "add here"). */
  action?: string;
  /** Rows for what is typed, after the results (a picker's Create “…” when nothing has that name; the pages whose
   *  text holds it), given the scope chosen. */
  extra?: (query: string, scope: string | undefined) => SearchItem[];
  /** A line for the selected result over the key footer: what Enter will do with it (a splice into a wire, or why it
   *  can't). None when it gives nothing. */
  footer?: (selected: SearchItem | undefined) => ReactNode;
  /** At most this many results (a library's thousands of classes): the best ones. */
  limit?: number;
  /** The groups stay in the order they first come (the items', then `extra`'s), the best match first within each,
   *  and keep their heads while typing (the reader's search across guides: this guide's results, then the others'). */
  grouped?: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState(scopes[0]);
  const [sel, setSel] = useState(0);
  const box = useRef<HTMLDivElement>(null);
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
  // the index is made when something is typed, and again only when what it reads changes: a parent may make the same
  // items anew at any render
  const words = useMemo(() => itemWords(inScope), [inScope]);
  const typed = !!fold(query);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `words` is what the index reads of `inScope`
  const index = useMemo(() => (typed ? indexItems(inScope) : undefined), [words, typed]);

  const results = useMemo(() => {
    const hits = index
      ? findItems(index, inScope, query, limit)
      : inScope.slice(0, limit).map((it) => ({ it, at: [] as number[] }));
    const more = (extra?.(query, scope) ?? []).map((it) => ({ it, at: grouped ? marksIn(it.label, query) : [] }));
    const all = [...hits, ...more];
    if (!grouped) return all;
    const first = new Map<string, number>();
    for (const it of [...inScope, ...more.map((m) => m.it)]) if (!first.has(it.group)) first.set(it.group, first.size);
    return all
      .map((r, n) => ({ r, n }))
      .sort((a, b) => first.get(a.r.it.group)! - first.get(b.r.it.group)! || a.n - b.n)
      .map(({ r }) => r);
  }, [index, inScope, query, scope, extra, limit, grouped]);
  const preview = footer?.(results[sel]?.it);

  const run = (n: number) => {
    const r = results[n];
    if (!r || r.it.disabled || commandsHeld()) return;
    onClose();
    r.it.run();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const d = (e.key === "ArrowDown" ? 1 : -1) * (up ? -1 : 1); // read upward: Up goes to the next result
      setSel((s) => (results.length ? (s + d + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(sel);
    } else if (e.key === "Tab" && scopes.length > 1) {
      e.preventDefault();
      const i = scopes.indexOf(scope ?? scopes[0]);
      setScope(scopes[(i + (e.shiftKey ? -1 : 1) + scopes.length) % scopes.length]);
      setSel(0);
    }
  };

  let lastGroup = "";
  const style = line
    ? ({
        "--search-x": `${line.left / z}px`,
        "--search-y": `${(line.bottom + LINE_GAP) / z}px`,
        "--search-b": `${(window.innerHeight - line.top + LINE_GAP) / z}px`,
        ...(place.room !== undefined ? { "--search-room": `${place.room}px` } : {}),
      } as CSSProperties)
    : at
      ? ({ "--search-x": `${at.x}px`, "--search-y": `${at.y}px` } as CSSProperties)
      : undefined;
  return (
    <div className={`search${floats ? " at" : ""}${line ? ` line ${side}` : ""}`} data-own-keys style={style}>
      {!floats && <div className="search-scrim" />}
      <div
        ref={box}
        className="search-box"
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
            aria-activedescendant={results[sel] ? `pb-search-${results[sel].it.id}` : undefined}
          />
          {scope && scope !== scopes[0] && <span className="search-scope">{scope}</span>}
          <kbd className="kbd">Esc</kbd>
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
        <div className="search-list" id="pb-search-list" role="listbox">
          {results.length === 0 && (
            <div className="search-empty">
              {empty && !query && !items.length ? empty : <>Nothing matches “{query}”</>}
            </div>
          )}
          {results.map((r, n) => {
            // a group's label sits over its rows as read: over the first one, or, read upward, over the last
            const head =
              query && !grouped
                ? undefined
                : up
                  ? results[n + 1]?.it.group !== r.it.group
                    ? r.it.group
                    : undefined
                  : r.it.group !== lastGroup
                    ? (lastGroup = r.it.group)
                    : undefined;
            return (
              <div key={r.it.id}>
                {head && (
                  <div className="search-group">
                    {r.it.groupGlyph}
                    {head}
                    {r.it.groupMeta && <span className="search-group-meta">{r.it.groupMeta}</span>}
                  </div>
                )}
                <div
                  id={`pb-search-${r.it.id}`}
                  className={`search-row${r.it.disabled ? " unavailable" : ""}`}
                  role="option"
                  aria-selected={n === sel}
                  aria-disabled={r.it.disabled || undefined}
                  title={r.it.disabled ? r.it.why : undefined}
                  onMouseMove={() => setSel(n)}
                  onClick={() => run(n)}
                >
                  {r.it.glyph ?? (r.it.icon ? <Icon name={r.it.icon} /> : <span />)}
                  <span>
                    <Marked text={r.it.label} at={r.at} />
                    {r.it.detail && <small>{r.it.detail}</small>}
                  </span>
                  {r.it.shortcut ? <kbd className="kbd">{describe(r.it.shortcut)}</kbd> : <span />}
                </div>
              </div>
            );
          })}
        </div>
        {preview !== undefined && preview !== null && preview !== false && (
          <div className="search-preview" aria-live="polite">
            {preview}
          </div>
        )}
        <div className="search-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> {action}
          </span>
          {scopes.length > 1 && (
            <span>
              <kbd>Tab</kbd> scope
            </span>
          )}
          <span>
            <kbd>Esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}
