import { useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { Tabs } from "../controls/controls.tsx";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { useGivesWay } from "../dialogs/giveWay.ts";
import { useHelpId } from "../help/HelpScope.tsx";
import { RemoveKey } from "../controls/Key.tsx";
import { useFocusBack } from "../dialogs/focusBack.ts";
import { copyText } from "../plainHttp.ts";
import { useFollowEnd } from "./followEnd.tsx";
/** One Console line; `node` names the block it is about. */
export type Log = { level: string; text: string; node?: string };
type Logs = Log[];

/** One line as plain text, for a bug report or a chat: level, block, message. */
export function logText(l: Log): string {
  const text = l.node && l.text.startsWith(`${l.node}: `) ? l.text.slice(l.node.length + 2) : l.text;
  return `[${l.level}]${l.node ? ` ${l.node}:` : ""} ${text}`;
}

/** A small key that copies `text` and says so for a moment. */
function CopyKey({
  text,
  label = "copy",
  title,
  className = "log-copy",
}: {
  text: () => string;
  label?: string;
  title: string;
  className?: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={className}
      title={title}
      onClick={() =>
        void copyText(text()).then((copied) => {
          if (!copied) return;
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        })
      }
    >
      {done ? "copied" : label}
    </button>
  );
}

const sameLine = (a: Log, b: Log) => a.level === b.level && a.text === b.text && a.node === b.node;

/** How many lines left the top between two lists of them: a log capped at its last lines loses its first ones. */
function droppedLines(was: Logs, now: Logs): number {
  let dropped = 0;
  while (dropped < was.length && !was.slice(dropped, dropped + now.length).every((l, i) => sameLine(l, now[i])))
    dropped++;
  return dropped;
}

/** The number of the first line shown among all that ever came, so that a line keeps its element, and the reader's
 *  view its place, when the lines above it are dropped. */
function useFirstLine(logs: Logs): number {
  const seen = useRef({ logs, first: 0 });
  if (seen.current.logs !== logs)
    seen.current = { logs, first: seen.current.first + droppedLines(seen.current.logs, logs) };
  return seen.current.first;
}

/**
 * The Console: what the station and app logged, newest last. Active from startup before the
 * first run so non-run actions and errors are visible immediately. A line that names a block
 * has a button that shows the block on the Flow page; every line has a copy key on hover.
 * It follows its end while it is there (useFollowEnd).
 */
export function Console({ logs, onBlock }: { logs: Logs; onBlock?: (id: string) => void }) {
  const first = useFirstLine(logs);
  const last = logs.at(-1);
  const { ref, onScroll, more } = useFollowEnd<HTMLOListElement>([first + logs.length, last?.level, last?.text]);
  return (
    <div className="pb-follow">
      <ol ref={ref} onScroll={onScroll} className="logs screen">
        {logs.length === 0 ? (
          <li className="log-info">Console ready.</li>
        ) : (
          logs.map((l, i) => (
            <li key={first + i} className={`log-${l.level}`}>
              {l.node && onBlock && (
                <button className="log-node" title="Show this block on the Flow page" onClick={() => onBlock(l.node!)}>
                  {l.node}
                </button>
              )}
              {l.node && l.text.startsWith(`${l.node}: `) ? l.text.slice(l.node.length + 2) : l.text}
              <CopyKey text={() => logText(l)} title="Copy this line" />
            </li>
          ))
        )}
      </ol>
      {more}
    </div>
  );
}

/**
 * One tab of the Console window (paperboat-ui#132): its label and count badge, what it shows, the words at the right of
 * the head (its line count, say), what Copy all copies (none: no Copy all) and keys of its own (Articula's Check model).
 */
export type ConsoleWindowTab = {
  value: string;
  label: string;
  count?: number;
  content: ReactNode;
  meta?: string;
  text?: () => string;
  tools?: ReactNode;
};

const lines = (n: number, errors: number) =>
  `${n} ${n === 1 ? "line" : "lines"}${errors ? ` · ${errors} ${errors === 1 ? "error" : "errors"}` : ""}`;

/**
 * The Console as a window floating in the middle of the screen, never a docked panel: View › Console, the rail's
 * Console or Ctrl ` toggle it; Escape, its × or a press outside closes it. With `tabs`, it shows them (each with its
 * count) and the chosen one's content; without, the log alone.
 */
export function ConsoleWindow({
  logs = [],
  errors = 0,
  tabs,
  tab,
  onTab,
  onBlock,
  onClose,
  triggerRef,
}: {
  logs?: Logs;
  errors?: number;
  /** Tabs instead of the log alone: Log, Messages, … */
  tabs?: ConsoleWindowTab[];
  /** The tab shown (controlled); else the window keeps its own, from the first. */
  tab?: string;
  onTab?: (tab: string) => void;
  onBlock?: (id: string) => void;
  onClose: () => void;
  /** The Console key that toggles this window; a press on it must not dismiss and reopen. */
  triggerRef?: RefObject<HTMLElement | null>;
}) {
  const root = useRef<HTMLElement>(null);
  const help = useHelpId(); // a HelpScope around it gives its help id (F1)
  useFocusBack();
  useDismiss(root, onClose, { triggerRef });
  useGivesWay(root);
  const [own, setOwn] = useState(tabs?.[0]?.value);
  const all: ConsoleWindowTab[] = tabs ?? [
    {
      value: "log",
      label: "Log",
      content: <Console logs={logs} onBlock={onBlock} />,
      meta: lines(logs.length, errors),
      text: logs.length ? () => logs.map(logText).join("\n") : undefined,
    },
  ];
  const shown = all.find((t) => t.value === (tab ?? own)) ?? all[0];
  return (
    <section className="console-window" role="dialog" aria-label="Console" ref={root} data-help={help}>
      <header className="console-head">
        <h2>Console</h2>
        {tabs && (
          <Tabs
            label="Console"
            value={shown.value}
            onChange={(v) => (setOwn(v), onTab?.(v))}
            tabs={tabs.map((t) => ({ value: t.value, label: t.label, count: t.count || undefined }))}
          />
        )}
        <span className="lbl">{shown.meta}</span>
        {shown.tools}
        {shown.text && (
          <CopyKey text={shown.text} label="Copy all" title="Copy every line as plain text" className="key quiet sm" />
        )}
        <RemoveKey label="Close the Console (Esc)" onClick={onClose} />
      </header>
      <div className="console-body" role={tabs ? "tabpanel" : undefined}>
        {shown.content}
      </div>
    </section>
  );
}
