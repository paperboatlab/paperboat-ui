// The package manager panel (first Julix's "julia up", now every app's): the runtime and its
// channels, the installed packages ("Installed"), and a registry to search and add from ("Add packages").
// Julix shows Julia (juliaup, the workspace project, General), Simplicial its toolkits,
// Articula the Modelica libraries. The app owns loading and the actions; this owns layout,
// the switch between the two, its words, search and the detail card.
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Select } from "../controls/Select.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { searchRegistry } from "./pageModel.ts";

export type RuntimeChannel = {
  name: string;
  version: string /** A newer version, if any. */;
  update?: string;
  current?: boolean;
};
/** A key the app adds to a section's head or foot (Restart station, Update index). */
export type PackageAction = { label: string; run: () => void; title?: string; disabled?: boolean };

export type PackageRuntime = {
  /** "julia up", "paperboat", "openmodelica". */
  title: string;
  /** "juliaup 1.17.4", "0.1.0-alpha.3". */
  tag?: string;
  channels?: RuntimeChannel[];
  /** Under the channels when there are none (how to install the runtime manager, say). */
  hint?: string;
  update?: PackageAction;
};

export type InstalledPackage = {
  name: string;
  version?: string;
  /** In words, beside the version: "installing…", "required". */
  status?: string;
  /** Why it can't be removed; absent: it can. */
  keep?: string;
  /** A newer release than `version`, offered as an update. */
  update?: string;
  /** Where it came from when that is not the registry: a folder or a Git address. Never looked up in a registry. */
  from?: { kind: "folder" | "git"; where?: string };
};

export type PackageEnvironment = {
  tag?: string;
  path?: string;
  tags?: string[];
  packages: InstalledPackage[];
  /** "No packages in this project yet." Absent: "No packages yet.", by the panel's noun. */
  empty?: string;
  /** Keys in the foot (Update packages, Restart station). */
  actions?: PackageAction[];
  remove?: (name: string) => void;
  /** Install `version` over the installed one (a package's `update`). */
  update?: (name: string, version: string) => void;
  /** More about an installed package, the registry's own (what `registry.detail` gives), read when it is chosen, never
   *  at load. Absent: a row is not chosen. A package that came from a folder or Git is not asked; one it rejects (not
   *  in the registry, no network) shows what is known here and says there is no more. */
  info?: (name: string) => Promise<RegistryDetail | null>;
};

export type RegistryItem = {
  name: string;
  latest?: string;
  /** A second line under the name (a path, a short description). */
  note?: string;
  description?: string;
  repo?: string;
  versions?: string[];
};
export type RegistryDetail = RegistryItem & { facts?: string[]; id?: string };

export type PackageRegistry = {
  /** The registry's own name. Not shown: the panel says what is searched (`placeholder`) and `from`. */
  title?: string;
  /** Where its packages are from, in a name people know ("Julia's General registry"): "from …" on a chosen package's
   *  card. Absent: nothing is said. */
  from?: string;
  /** Its address ("github.com/JuliaRegistries"), the tip of `from`. */
  source?: string;
  /** The search field's words. Absent: "Search packages", by the panel's noun. */
  placeholder?: string;
  /** What shows before a search: the popular shelf, or the whole catalog when it is small. */
  items: RegistryItem[];
  /** The heading over `items`. Absent: "Suggested" when the registry has a search, else how many there are. */
  itemsLabel?: string;
  /** A sentence under the search field, only while it is true ("You are offline: …"). */
  notice?: string;
  /** A server-side search for a big registry; absent: `items` are filtered here. No `total`: what came back is what was
   *  typed, not looked up, so nothing is said to be found. */
  search?: (query: string) => Promise<{ results: RegistryItem[]; total?: number }>;
  /** More about one package; absent: the card shows what `items` has. */
  detail?: (name: string) => Promise<RegistryDetail>;
  /** Add (install) a package, at a version when the card offers a choice. */
  add: (name: string, version?: string) => void;
  /** Versions pick from the card's list (Paperboat's tags); else they are shown only. */
  pickVersion?: boolean;
  /** A version is added by typing it after the name ("DataFrames@1.6"): said once under a search's results. */
  typeVersion?: boolean;
  loading?: string;
  error?: string;
  retry?: () => void;
};

export type PackagePanelProps = {
  runtime: PackageRuntime | null;
  environment: PackageEnvironment | null;
  registry: PackageRegistry;
  /** One operation at a time: what is running, in words ("adding Plots"); "" when idle. */
  busy: string;
  /** Why the last operation failed. After a package's add, remove or update it is about that package and stands on its
   *  card or row; any other is the panel's own, at its foot. An app clears it as the next operation starts. */
  error?: string;
  /** The last command's output tail. */
  output?: string;
  /** Read once while nothing is known yet. */
  loading?: string;
  /** The word for one package ("package", "toolkit", "library"): in the second tab ("Add packages") and in hints. */
  noun?: string;
};

type View = "installed" | "add";

const Remove = ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) => (
  <button className="pk-rm" type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick}>
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path d="M4 4l6 6M10 4l-6 6" />
    </svg>
  </button>
);

/** A wait on this panel (reading, searching, adding, removing): the spinner beside its words. */
const Busy = ({ what }: { what: string }) => (
  <div className="pk-busy">
    <Spinner size={12} /> {what}…
  </div>
);

/** Where an installed package came from, in words: only a folder's or a Git address; the registry's is not said. */
const fromWords = (from: NonNullable<InstalledPackage["from"]>) =>
  `from ${from.kind === "folder" ? "a folder" : "Git"}${from.where ? `: ${from.where}` : ""}`;

/** One package's card, in the registry (a package to add) and under the environment (an installed one): its name and a
 *  tag, what it is, its facts, versions and repository, then its keys. `wait`: what is being read (the spinner stands
 *  in place of the description); `quiet`: a line in the description's place when there is nothing more to say;
 *  `error`: why it couldn't be added. */
function PackageCard({
  detail,
  from,
  tag,
  versions = true,
  wait,
  quiet,
  error,
  onClose,
  children,
}: {
  detail: RegistryDetail;
  /** The registry it is in, the first fact ("from Julia's General registry"). */
  from?: { name: string; source?: string };
  tag: string;
  versions?: boolean;
  wait?: string;
  quiet?: string;
  error?: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="pk-card">
      <div className="pk-card-head">
        <b>{detail.name}</b>
        <span className="tag">{tag}</span>
        <Remove label="Close" onClick={onClose} />
      </div>
      {wait ? (
        <Busy what={wait} />
      ) : quiet ? (
        <p className="pk-desc pk-quiet">{quiet}</p>
      ) : (
        <p className="pk-desc">{detail.description || "No description."}</p>
      )}
      {(from || (detail.facts && detail.facts.length > 0)) && (
        <div className="pk-facts">
          {from && <span title={from.source}>from {from.name}</span>}
          {detail.facts?.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </div>
      )}
      {versions && detail.versions && detail.versions.length > 0 && (
        <div className="pk-versions">
          {detail.versions.map((v) => (
            <span className="tag" key={v}>
              {v}
            </span>
          ))}
        </div>
      )}
      {detail.repo && (
        <a className="pk-repo" href={detail.repo.replace(/\.git$/, "")} target="_blank" rel="noreferrer">
          {repoLabel(detail.repo)}
        </a>
      )}
      {children && <div className="pk-actions">{children}</div>}
      {error && <div className="pk-error">{error}</div>}
    </div>
  );
}

/** "toolkits", "libraries": the panel's noun for more than one. */
const many = (noun: string) => (/[^aeiou]y$/.test(noun) ? `${noun.slice(0, -1)}ies` : `${noun}s`);
const counted = (n: number, noun: string) => `${n} ${n === 1 ? noun : many(noun)}`;

const repoLabel = (repo: string) => repo.replace(/^https?:\/\/(www\.)?github\.com\//, "").replace(/\.git$/, "");

export function PackagePanel({
  runtime,
  environment,
  registry,
  busy,
  error,
  output,
  loading,
  noun = "package",
}: PackagePanelProps) {
  const [view, setView] = useState<View>("installed");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ results: RegistryItem[]; total?: number } | null>(null);
  const [searching, setSearching] = useState("");
  const [searchError, setSearchError] = useState("");
  const [detail, setDetail] = useState<RegistryDetail | null>(null);
  const [version, setVersion] = useState("");
  // The installed package chosen, and what is known of it: the answer to the one question asked last, so a quick
  // switch never shows the other's information.
  const [look, setLook] = useState<{
    name: string;
    state: "loading" | "found" | "none";
    detail?: RegistryDetail;
  } | null>(null);
  const asked = useRef(0);
  const opened = useRef(0);
  const installed = new Set((environment?.packages ?? []).map((p) => p.name));
  const text = query.trim();
  const local = !registry.search;

  // A big registry is searched by the app (debounced); a small one is filtered here.
  useEffect(() => {
    if (local || view !== "add" || text.length < 2) {
      setFound(null);
      setSearchError("");
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      setSearching("searching");
      setSearchError("");
      registry.search!(text)
        .then((r) => live && setFound(r))
        .catch((e) => live && setSearchError(String((e as Error).message ?? e)))
        .finally(() => live && setSearching(""));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text, view, local, registry.search]);

  const filtered = local && text ? searchRegistry(registry.items, text) : null; // the exact name first
  const shown = filtered ?? found?.results ?? registry.items;
  const searched = Boolean(filtered ?? found);
  const count = filtered ? filtered.length : found?.total;
  const heading = searched
    ? Boolean(count) && // none has its own sentence
      `${counted(count!, noun)} found${count! > shown.length ? `, the first ${shown.length} shown` : ""}`
    : registry.items.length > 0 &&
      (registry.itemsLabel ?? (local ? counted(registry.items.length, noun) : "Suggested"));
  const addMany = `Add ${many(noun)}`; // the second tab, and the key under the list that goes there
  const placeholder = registry.placeholder ?? `Search ${many(noun)}`;
  // a name there is, as the registry writes it: the one typed ("dataframes", DataFrames), else the first found
  const named = (shown.find((i) => i.name.toLowerCase() === text.toLowerCase()) ?? shown[0])?.name;

  const open = (item: RegistryItem) => {
    const mine = ++opened.current; // an answer for the package chosen before is no answer
    setVersion(item.versions?.[0] ?? item.latest ?? "");
    if (!registry.detail) return setDetail(item);
    setDetail(null);
    setSearching(`reading ${item.name}`);
    registry
      .detail(item.name)
      .then((d) => {
        if (mine !== opened.current) return;
        setDetail(d);
        setVersion(d.versions?.[0] ?? d.latest ?? "");
      })
      .catch((e) => mine === opened.current && setSearchError(String((e as Error).message ?? e)))
      .finally(() => mine === opened.current && setSearching(""));
  };

  // Choosing an installed package asks for its information then (not at load); the same one again closes it.
  const choose = (p: InstalledPackage) => {
    const mine = ++asked.current;
    if (look?.name === p.name) return setLook(null);
    if (!environment?.info || p.from) return setLook({ name: p.name, state: "none" }); // a folder's or Git's: never asked
    setLook({ name: p.name, state: "loading" });
    environment
      .info(p.name)
      .then(
        (d) => d,
        () => null, // not in the registry, no network: what is known, and a quiet line; never an error
      )
      .then(
        (d) => mine === asked.current && setLook({ name: p.name, state: d ? "found" : "none", detail: d ?? undefined }),
      );
  };
  const chosen = environment?.packages.find((p) => p.name === look?.name);
  // a package that is gone (removed, the list read again) has no card
  useEffect(() => {
    if (look && !chosen) {
      asked.current++;
      setLook(null);
    }
  }, [look, chosen]);

  // An `error` after a package's add, remove or update is about that package: it stands on its card or row, in the view
  // it was asked in, and nowhere else (paperboat-ui#600). One that comes while neither shows (`away`) stands at the foot
  // with the package's name, until the search, the view or the open card changes.
  const about = useRef<{ name: string; view: View } | null>(null);
  const [refusal, setRefusal] = useState<{ name: string; view: View; away: boolean } | null>(null);
  const ask = (name: string, run: () => void) => {
    about.current = { name, view };
    run();
  };
  const refused = (name: string) => (refusal?.name === name && refusal.view === view ? error : undefined);
  useLayoutEffect(() => {
    const of = error ? about.current : null;
    if (error) about.current = null; // the next one is the next operation's
    const there = view === "installed" ? environment?.packages : detail ? [detail] : shown;
    setRefusal(of && { ...of, away: of.view !== view || !there?.some((p) => p.name === of.name) });
  }, [error]); // eslint-disable-line react-hooks/exhaustive-deps -- where the person is as it comes
  useEffect(() => {
    if (!busy && !error) about.current = null; // done, with nothing to say
  }, [busy, error]);
  useEffect(() => setRefusal((r) => (r?.away ? { ...r, away: false } : r)), [view, text, detail?.name]);

  return (
    <div className="pk">
      {runtime && (
        <>
          <div className="pk-head">
            <div className="pk-title">
              <b>{runtime.title}</b>
              {runtime.tag && <span className="tag">{runtime.tag}</span>}
            </div>
            {runtime.update && (
              <button
                className="key sm"
                onClick={runtime.update.run}
                disabled={Boolean(busy) || runtime.update.disabled}
                title={runtime.update.title}
              >
                {runtime.update.label}
              </button>
            )}
          </div>
          {runtime.channels && runtime.channels.length > 0 ? (
            <div className="pk-chans">
              {runtime.channels.map((c) => (
                <div className={`pk-ch${c.current ? " on" : ""}`} key={c.name}>
                  <span className="nm">{c.current ? `[ ${c.name} ]` : c.name}</span>
                  <span className="ver">{c.version}</span>
                  <span className={`upd${c.update ? " has" : ""}`}>{c.update ? `→ ${c.update}` : "current"}</span>
                </div>
              ))}
            </div>
          ) : (
            runtime.hint && <p className="hint">{runtime.hint}</p>
          )}
          <div className="rule" />
        </>
      )}

      <div className="pk-subtabs seg" role="tablist" aria-label="Packages view">
        <button
          type="button"
          role="tab"
          aria-selected={view === "installed"}
          className={`opt${view === "installed" ? " on" : ""}`}
          onClick={() => setView("installed")}
        >
          Installed
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "add"}
          className={`opt${view === "add" ? " on" : ""}`}
          onClick={() => setView("add")}
        >
          {addMany}
        </button>
      </div>

      {view === "installed" ? (
        !environment ? (
          <div className="pk-loading">
            {loading ? (
              <>
                <Spinner size={12} /> {loading}…
              </>
            ) : (
              "Nothing reported yet."
            )}
          </div>
        ) : (
          <>
            {/* The subtab already names the section: a head only when there's a tag to show. */}
            {environment.tag && (
              <div className="pk-head">
                <span className="tag">{environment.tag}</span>
              </div>
            )}
            {environment.path && (
              <div className="pk-path" title={environment.path}>
                {environment.path}
              </div>
            )}
            {environment.tags && environment.tags.length > 0 && (
              <div className="pk-tags">
                {environment.tags.map((t) => (
                  <span className="tag" key={t}>
                    {t}
                  </span>
                ))}
              </div>
            )}
            <div className="pk-list">
              {environment.packages.map((p) => (
                <Fragment key={p.name}>
                  <div
                    className={`pk-pkg${p.update && environment.update ? " has-update" : ""}${look?.name === p.name ? " picked" : ""}`}
                  >
                    {environment.info ? (
                      <button
                        className="pk-name"
                        type="button"
                        aria-pressed={look?.name === p.name}
                        title={`About ${p.name}`}
                        onClick={() => choose(p)}
                      >
                        <span className="nm">{p.name}</span>
                      </button>
                    ) : (
                      <span className="nm">{p.name}</span>
                    )}
                    <span className="ver">
                      {p.status ?? p.version ?? "—"}
                      {!p.status && p.update && <span className="upd has"> → {p.update}</span>}
                    </span>
                    {p.update && environment.update && !p.status && (
                      <button
                        type="button"
                        className="key sm"
                        disabled={Boolean(busy)}
                        title={`Update ${p.name} to ${p.update}`}
                        onClick={() => ask(p.name, () => environment.update!(p.name, p.update!))}
                      >
                        Update
                      </button>
                    )}
                    {environment.remove ? (
                      <Remove
                        label={p.keep ?? `Remove ${p.name}`}
                        disabled={Boolean(busy) || Boolean(p.keep)}
                        onClick={() => ask(p.name, () => environment.remove!(p.name))}
                      />
                    ) : (
                      <span />
                    )}
                  </div>
                  {refused(p.name) && <div className="pk-error">{error}</div>}
                </Fragment>
              ))}
              {environment.packages.length === 0 && (
                <p className="hint">{environment.empty ?? `No ${many(noun)} yet.`}</p>
              )}
            </div>
            <div className="pk-foot">
              <button className="key sm" type="button" onClick={() => setView("add")}>
                {addMany}
              </button>
              <span className="sp" />
              {environment.actions?.map((a) => (
                <button
                  key={a.label}
                  className="key sm"
                  onClick={a.run}
                  disabled={Boolean(busy) || a.disabled}
                  title={a.title}
                >
                  {a.label}
                </button>
              ))}
              <span className="tag">{environment.packages.length} installed</span>
            </div>
            {look && chosen && (
              <PackageCard
                detail={{
                  ...(look.detail ?? { name: chosen.name }),
                  facts: [
                    look.detail?.latest && chosen.version && look.detail.latest !== chosen.version
                      ? `newest ${look.detail.latest}`
                      : "",
                    chosen.from ? fromWords(chosen.from) : "",
                    ...(look.detail?.facts ?? []),
                  ].filter(Boolean),
                }}
                tag={chosen.version ?? "—"}
                wait={look.state === "loading" ? `reading ${chosen.name}` : undefined}
                quiet={look.state === "none" ? "no more information" : undefined}
                onClose={() => (asked.current++, setLook(null))}
              >
                <span className="tag pk-installed">installed</span>
                <span className="sp" />
                {look.detail?.id && <span className="tag">{look.detail.id}</span>}
              </PackageCard>
            )}
          </>
        )
      ) : (
        <>
          <form onSubmit={(e) => e.preventDefault()}>
            <label className="well pk-find">
              <Icon name="search" />
              <input
                value={query}
                onChange={(e) => (setQuery(e.target.value), setDetail(null))}
                placeholder={placeholder}
                aria-label={placeholder}
                spellCheck={false}
              />
            </label>
          </form>
          {registry.notice && (
            <p className="pk-notice" role="status">
              {registry.notice}
            </p>
          )}
          {detail ? (
            <PackageCard
              detail={detail}
              from={registry.from ? { name: registry.from, source: registry.source } : undefined}
              tag={detail.latest || "—"}
              versions={!registry.pickVersion}
              error={refused(detail.name)}
              onClose={() => setDetail(null)}
            >
              {registry.pickVersion && detail.versions && detail.versions.length > 0 && (
                <Select
                  label="Version"
                  value={version}
                  onChange={setVersion}
                  options={detail.versions.map((v) => ({ value: v, label: v }))}
                />
              )}
              {installed.has(detail.name) &&
              (!registry.pickVersion ||
                version === environment?.packages.find((p) => p.name === detail.name)?.version) ? (
                <span className="tag pk-installed">installed</span>
              ) : (
                <button
                  className="key sm"
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() =>
                    ask(detail.name, () => registry.add(detail.name, registry.pickVersion ? version : undefined))
                  }
                >
                  {installed.has(detail.name) ? `Switch to ${version}` : `Add ${detail.name}`}
                </button>
              )}
              <span className="sp" />
              {detail.id && <span className="tag">{detail.id}</span>}
            </PackageCard>
          ) : (
            <div className="pk-results">
              {heading && <div className="pk-heading">{heading}</div>}
              {shown.map((item) => (
                <Fragment key={item.name}>
                  <div className="pk-row">
                    <button className="pk-name" type="button" onClick={() => open(item)}>
                      <span className="nm">{item.name}</span>
                      {(item.note ?? item.description) && <span className="note">{item.note ?? item.description}</span>}
                    </button>
                    {item.latest ? <span className="tag pk-latest">{item.latest}</span> : <span />}
                    {installed.has(item.name) ? (
                      <span className="tag pk-installed">added</span>
                    ) : (
                      <button
                        className="key sm"
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          registry.pickVersion ? open(item) : ask(item.name, () => registry.add(item.name))
                        }
                      >
                        Add
                      </button>
                    )}
                  </div>
                  {refused(item.name) && <div className="pk-error">{error}</div>}
                </Fragment>
              ))}
              {/* a registry with a search and no shelf has nothing to say before one */}
              {(local || searched) &&
                !searching &&
                !registry.loading &&
                shown.length === 0 &&
                !searchError &&
                !registry.error && (
                  <p className="hint">
                    {text ? `No ${noun} matches “${text}”.` : `There are no ${many(noun)} to add.`}
                  </p>
                )}
              {registry.typeVersion && searched && !searching && named && !text.includes("@") && (
                <p className="hint">For a certain version, type {named}@1.6</p>
              )}
            </div>
          )}
          {(searching || registry.loading) && <Busy what={searching || registry.loading!} />}
          {(searchError || registry.error) && (
            <div className="pk-error">
              {searchError || registry.error}
              {registry.retry && !searchError && (
                <button type="button" className="plain tag" onClick={registry.retry}>
                  retry
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* While nothing is known yet the loading line already says it. */}
      {busy && (environment || view === "add") && <Busy what={busy} />}
      {error && (!refusal || refusal.away) && (
        <div className="pk-error">{refusal ? `${refusal.name}: ${error}` : error}</div>
      )}
      {output && (
        <pre className="pk-log" aria-label="Last command output">
          {output.slice(-2400)}
        </pre>
      )}
    </div>
  );
}
