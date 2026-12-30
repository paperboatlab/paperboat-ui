// Help, the one entry point every app shares: the Help key in the top bar and F1 open the same
// window (search, a list, a page). The app only says what it documents (a HelpProvider): Julia
// docstrings in MX, Modelica class docs in OM, block references in Paperboat. The keyboard
// shortcuts page is built here from the app's command registry, so it can't drift from the menus.
import DOMPurify from "dompurify";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { describe, type Command } from "../commands/commands.ts";
import { helpOrder, matches, SHORTCUTS, type HelpItem, type HelpPage, type HelpProvider } from "./helpModel.ts";
import { Key } from "../controls/Key.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import { DialogList, DialogWork } from "../dialogs/windowSlots.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Panel } from "../layout/Panel.tsx";
import { composing } from "../controls/composing.ts";

// What documentation is made of: text, headings, lists, tables, pictures, links and code. Of any other element at
// most its words stay.
const ELEMENTS = (
  "h1 h2 h3 h4 h5 h6 p div span br hr wbr blockquote pre address center " +
  "em strong b i u s strike del ins mark small big sub sup font q cite dfn abbr code kbd samp var tt " +
  "ul ol li dl dt dd details summary " +
  "table caption colgroup col thead tbody tfoot tr th td " +
  "img figure figcaption a"
).split(" ");
const ATTRIBUTES = (
  "href src alt title lang dir class width height align valign border cellpadding cellspacing colspan rowspan span " +
  "headers scope summary nowrap bgcolor color face size hspace vspace start type value reversed open"
).split(" ");
/** The classes ui.css styles in a page (`.help-html`): any other would put a look of the app's own on it. */
const CLASSES = ["admonition", "admonition-title", "sig"];
/** Where a link or a picture may lead: the web, mail, and a Modelica library's own pages and files. */
const SCHEMES = ["http:", "https:", "mailto:", "modelica:"];
/** A whole address of one of `SCHEMES`: one that only means something beside another page is none. */
const leads = (address: string) => {
  try {
    return SCHEMES.includes(new URL(address).protocol);
  } catch {
    return false;
  }
};

let purify: ReturnType<typeof DOMPurify> | undefined;

/** Docs HTML from a package, a library or a file, as formatting only: the elements, attributes and addresses above. */
export function sanitizeHtml(html: string): string {
  purify ??= DOMPurify(window);
  if (!purify.isSupported) return ""; // it would hand the text back as it came
  const body = purify.sanitize(html, {
    ALLOWED_TAGS: ELEMENTS,
    ALLOWED_ATTR: ATTRIBUTES,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    // DOMPurify's own, which holds for every attribute's value, with `SCHEMES` for the schemes
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|modelica):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i,
    RETURN_DOM: true,
  });
  if (!body) return "";
  for (const el of body.querySelectorAll("*")) {
    for (const name of ["href", "src"]) {
      const address = el.getAttribute(name);
      if (address !== null && !leads(address)) el.removeAttribute(name);
    }
    const kept = [...el.classList].filter((c) => CLASSES.includes(c));
    if (kept.length) el.setAttribute("class", kept.join(" "));
    else el.removeAttribute("class");
    if (el.tagName === "A") {
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    }
  }
  return body.innerHTML;
}

/** Plain text: blank lines split paragraphs, "## " starts a heading, "- " a list item, `code` in backticks. */
function TextPage({ text }: { text: string }) {
  const inline = (s: string) => s.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));
  return (
    <>
      {text.split(/\n\s*\n/).map((block, i) => {
        const lines = block.split("\n").filter((l) => l.trim());
        if (lines.length === 1 && lines[0].startsWith("## ")) return <h3 key={i}>{inline(lines[0].slice(3))}</h3>;
        if (lines.length && lines.every((l) => l.trimStart().startsWith("- ")))
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.trimStart().slice(2))}</li>
              ))}
            </ul>
          );
        return <p key={i}>{inline(lines.join(" "))}</p>;
      })}
    </>
  );
}

function shortcutsPage(commands: Command[]): HelpPage {
  const keyed = commands.filter((c) => c.shortcut);
  return {
    title: "Keyboard shortcuts",
    kind: "guide",
    text:
      keyed.map((c) => `- \`${describe(c.shortcut ?? "")}\` ${c.label.replace(/…$/, "")}`).join("\n") ||
      "No shortcuts.",
  };
}

/**
 * The Help window: a search field, what matches on the left, the chosen page on the right.
 * `query` opens it on something (F1 on a word, a selected block); an exact title match opens that page.
 */
export function HelpWindow({
  app,
  provider,
  commands = [],
  query: initial = "",
  onClose,
}: {
  /** The app's name, in the head. */
  app: string;
  provider: HelpProvider;
  /** The app's command registry, for the keyboard shortcuts page. */
  commands?: Command[];
  query?: string;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initial);
  const [items, setItems] = useState<HelpItem[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [page, setPage] = useState<HelpPage | null>(null);
  const [loading, setLoading] = useState(false);
  // other guides are asked for once somebody types, not for the word Help opened on
  const [typed, setTyped] = useState(false);
  const [waiting, setWaiting] = useState(false);
  // the words the list on show answers: nothing is said not to match before it was searched for
  const [answered, setAnswered] = useState<{ query: string; provider: HelpProvider } | null>(null);
  const shortcuts = useMemo<HelpItem>(
    () => ({ id: SHORTCUTS, title: "Keyboard shortcuts", kind: "guide", summary: "every key the menus know" }),
    [],
  );

  useEffect(() => {
    let live = true;
    const q = query.trim();
    const list = (got: HelpItem[]) => {
      const all = helpOrder([...got, ...(commands.length && matches(shortcuts, query) ? [shortcuts] : [])]);
      setItems(all);
      setAnswered({ query, provider });
      setChosen((prev) => {
        if (prev && all.some((i) => i.id === prev)) return prev;
        const named = all.find((i) => i.title === q) ?? all.find((i) => i.title.toLowerCase() === q.toLowerCase());
        return (named ?? all[0])?.id ?? null;
      });
    };
    void Promise.resolve(provider.items(q)).then(async (got) => {
      if (!live) return;
      const more = typed && q ? provider.later?.(q) : undefined;
      setWaiting(!!more);
      list(got);
      const late = await more?.catch(() => []);
      if (!live) return;
      setWaiting(false);
      if (late?.length) list([...got, ...late]);
    });
    return () => {
      live = false;
    };
  }, [query, provider, typed]);

  useEffect(() => {
    if (!chosen) {
      setPage(null);
      return;
    }
    let live = true;
    setLoading(true);
    void Promise.resolve(chosen === SHORTCUTS ? shortcutsPage(commands) : provider.page(chosen)).then((got) => {
      if (!live) return;
      setPage(got);
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [chosen, provider]);

  const html = useMemo(() => (page?.html ? sanitizeHtml(page.html) : ""), [page]);
  const at = items.findIndex((i) => i.id === chosen);
  /** Closes Help, then opens the entry: the focus is back where Help was opened from when it does. */
  const go = (item: HelpItem) => {
    onClose();
    setTimeout(() => item.open?.(), 0);
  };
  const onKey = (e: KeyboardEvent) => {
    if (composing(e)) return;
    if (e.key === "Enter" && items[at]?.open) {
      e.preventDefault();
      go(items[at]);
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const next = items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % Math.max(1, items.length)];
    if (next) setChosen(next.id);
  };

  return (
    <Dialog type="finder" title="Help" tags={[app]} className="help-window" onClose={onClose}>
      <DialogList
        name="Topics"
        showName={false}
        width={250}
        find={
          <label className="well find help-search">
            <Icon name="search" />
            <input
              autoFocus
              type="search"
              value={query}
              placeholder="Search help"
              aria-label="Search help"
              spellCheck={false}
              onChange={(e) => {
                setTyped(true);
                setQuery(e.target.value);
              }}
              onKeyDown={onKey}
            />
          </label>
        }
      >
        <ul className="help-list" role="listbox" aria-label="Help topics">
          {items.map((item) => (
            <li
              key={item.id}
              role="option"
              aria-selected={item.id === chosen}
              className={item.id === chosen ? "on" : ""}
              onClick={() => (item.open ? go(item) : setChosen(item.id))}
            >
              <b>{item.title}</b>
              {(item.kind || item.summary) && (
                <small>
                  {item.kind && <span className="help-kind">{item.kind}</span>}
                  {item.summary}
                </small>
              )}
            </li>
          ))}
          {items.length === 0 &&
            !waiting &&
            answered?.query === query &&
            answered.provider === provider &&
            query.trim() && <li className="help-empty">Nothing matches “{query}”.</li>}
        </ul>
      </DialogList>
      <DialogWork>
        <Panel name={page?.title ?? "Page"} showName={false} fill>
          <article className="help-page" aria-live="polite" aria-busy={loading}>
            {page ? (
              <>
                <header>
                  <h2>{page.title}</h2>
                  {page.kind && <span className="help-kind">{page.kind}</span>}
                </header>
                {page.text && <TextPage text={page.text} />}
                {html && (
                  <div
                    className="help-html"
                    dangerouslySetInnerHTML={{ __html: html }}
                    onClick={(e) => {
                      const href = (e.target as HTMLElement).closest("a")?.getAttribute("href");
                      const next = href ? provider.link?.(href) : null;
                      if (next) {
                        e.preventDefault();
                        setQuery(next);
                        setChosen(null);
                      }
                    }}
                  />
                )}
                {items[at]?.open && (
                  <p>
                    <Key onClick={() => go(items[at])}>Open</Key>
                  </p>
                )}
                {page.link && (
                  <p>
                    <a href={page.link.href} target="_blank" rel="noopener noreferrer">
                      {page.link.label} ↗
                    </a>
                  </p>
                )}
              </>
            ) : (
              <p className="help-empty">
                {loading ? "Loading…" : chosen ? "No documentation found." : "Type a name to look it up."}
              </p>
            )}
          </article>
        </Panel>
      </DialogWork>
    </Dialog>
  );
}
