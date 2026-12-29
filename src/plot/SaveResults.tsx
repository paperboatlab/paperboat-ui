// Save results… (the results format; the mockup approved 2026-12-14): one of the app's kept runs, held by the pbr
// service, made a file in the folder by `subset`, so nothing is thinned and no app writes a `.pbr` of its own. The run
// (the latest, or another kept one), where it goes, its title and description, and what the file holds.
import { useEffect, useRef, useState } from "react";
import { Key } from "../controls/Key.tsx";
import { Select } from "../controls/Select.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import type { FileHead } from "../pbr/answers.ts";
import { pbrClient, type PbrClient, PbrServiceError } from "../pbr/client.ts";
import { openResults } from "../results/resultsRemote.ts";
import { composing } from "../controls/composing.ts";

export type SaveResultsProps = {
  /** The service; by default the app server's relay. */
  client?: PbrClient;
  /** The app: whose kept runs these are, and who the file's mark names. */
  app: string;
  appVersion?: string;
  /** What the file is named by (the model's or flow's name); the date and time go after it. */
  name: string;
  /** The folder it goes to unless another is typed. */
  dir?: string;
  /** Saved, at this path of the folder. */
  onSaved: (path: string) => void;
  onClose: () => void;
};

const two = (n: number) => String(n).padStart(2, "0");
const date = (at: Date) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
/** Where the naming rule puts a file saved `at` (the service's own, which also counts past a taken name). */
export function offeredPath(dir: string, name: string, at: Date): string {
  return `${dir ? `${dir}/` : ""}${name} ${date(at)} ${two(at.getHours())}-${two(at.getMinutes())}.pbr`;
}

function runLabel(run: FileHead, k: number): string {
  const at = new Date(run.created);
  const when = Number.isNaN(at.getTime())
    ? ""
    : `${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
  const what = run.title || run.path.replace(/\.pbr$/, "");
  return [what, when, k === 0 ? "the latest" : ""].filter(Boolean).join(" · ");
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What a kept run holds, as the dialog's chips say it, and its description. */
async function holds(client: PbrClient, path: string) {
  const results = await openResults(path, { client });
  const [parameters, parts] = await Promise.all([results.parameters(), client.open(path).parts()]);
  const section = (results.manifest.results ?? {}) as Record<string, unknown>;
  const chips = [
    count(results.signals.length, "variable"),
    parameters.length ? count(parameters.length, "parameter") : "",
    section.solver ? "setup" : "",
    parts.some((p) => p.path.startsWith("sources/")) ? "model files" : "",
    parts.some((p) => p.path === "log.csv") ? "log" : "",
    results.views.length ? count(results.views.length, "plot") : "",
  ].filter(Boolean);
  const description = results.manifest.description;
  return { chips, description: typeof description === "string" ? description : "" };
}

export function SaveResults({ client, app, appVersion, name, dir = "runs", onSaved, onClose }: SaveResultsProps) {
  const service = useRef(client ?? pbrClient()).current;
  const kept = useRef(service.spool(app)).current;
  const offered = useRef(offeredPath(dir, name, new Date())).current;
  const [runs, setRuns] = useState<FileHead[]>();
  const [run, setRun] = useState("");
  const [path, setPath] = useState(offered);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [held, setHeld] = useState<{ run: string; chips: string[]; description: string }>();
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  /** The typed path has a file: the next press writes over it. */
  const [over, setOver] = useState("");

  useEffect(() => {
    service
      .find({ spool: app })
      .then((found) => {
        const ended = found.filter((f) => f.state !== "writing");
        setRuns(ended);
        setRun(ended[0]?.path ?? "");
      })
      .catch((e: Error) => setSaid(e.message));
  }, [service, app]);

  const chosen = runs?.find((r) => r.path === run);
  useEffect(() => {
    if (!run) return;
    let left = false;
    holds(kept, run)
      .then((h) => {
        if (left) return;
        setHeld({ run, ...h });
        setDescription(h.description);
      })
      .catch((e: Error) => !left && setSaid(e.message));
    return () => {
      left = true;
    };
  }, [kept, run]);
  useEffect(() => setTitle(chosen?.title ?? ""), [chosen]);

  const there = (p: string) =>
    service.head(p).then(
      () => true,
      (e) => {
        if (e instanceof PbrServiceError && e.status === 404) return false;
        throw e;
      },
    );
  const to = path.trim();
  const ready = !busy && !!chosen && held?.run === run && to.endsWith(".pbr");

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setSaid("");
    try {
      // the path as offered is left to the service, which names by the same rule and writes over nothing
      if (to !== offered && over !== to && (await there(to))) {
        setOver(to);
        setSaid(`${to} is there already: Replace writes over it`);
        return;
      }
      const who = { app, ...(appVersion ? { app_version: appVersion } : {}) };
      const made = await service.subset({
        ...who,
        source: { spool: app, run },
        to: to === offered ? { name, dir } : { path: to },
        saved: "user",
      });
      const changed = title !== (chosen.title ?? "") || description !== held.description;
      if (changed) await service.patch(made.path, { ...who, title, description });
      onSaved(made.path);
      onClose();
    } catch (e) {
      setSaid((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, value: string, set: (v: string) => void, more = "", placeholder?: string) => (
    <>
      <span>{label}</span>
      <label className={`well sm${more}`}>
        <input
          name={label.toLowerCase().replace(" ", "-")}
          aria-label={label}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || composing(e)) return;
            e.preventDefault();
            void save();
          }}
        />
      </label>
    </>
  );

  return (
    <Dialog
      type="form"
      title="Save results"
      className="save-results"
      onClose={onClose}
      foot="One file a run; to compare, save each."
      actions={
        <>
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
          <Key kind="primary" disabled={!ready} onClick={() => void save()}>
            {over && over === to ? "Replace" : "Save"}
          </Key>
        </>
      }
    >
      <div className="save-fields">
        <span>Run</span>
        <Select
          label="Run"
          size="sm"
          value={run}
          options={(runs ?? []).map((r, k) => ({ value: r.path, label: runLabel(r, k) }))}
          disabled={!runs?.length}
          onChange={setRun}
        />
        {field("Save as", path, setPath)}
        {field("Title", title, setTitle, " words")}
        {field("Description", description, setDescription, " words", "optional")}
        <span>Holds</span>
        <span className="save-holds">
          {held?.run === run &&
            held.chips.map((c) => (
              <span key={c} className="tag">
                {c}
              </span>
            ))}
        </span>
      </div>
      <p className="save-said" role="status">
        {said || (runs && !runs.length ? "No kept run to save yet" : "")}
      </p>
    </Dialog>
  );
}
