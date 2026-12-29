// The offer to install the package of something you don't have, and then to do what it was chosen for: the window
// (PackageOffer), its two steps in order, a failure kept in it with the step that failed to try again. An example's
// (ExampleOffer) is this one with an example's words; what Ctrl K lists as not installed comes through `useInstallOffer`.
import { type ReactNode, useRef, useState } from "react";
import { type OfferedAddon, offeredAddons, offeredLabel, offeredVersion } from "../commands/commands.ts";
import type { ToInstall } from "../commands/listItems.ts";
import { kitToast } from "../feedback/catalogue.ts";
import type { ToastNews } from "../feedback/toastModel.ts";
import { PackageOffer } from "./PackageOffer.tsx";

/** What comes after the install, and its words. */
export type OfferNext = {
  run: () => void | Promise<void>;
  /** The key for both steps ("Install and open"), for this one alone once the package is in ("Open example"), and while
   *  it is done ("Opening…"). */
  both: string;
  alone: string;
  doing: string;
  /** Before a failure's words: "Installed, but the example could not open: ". */
  failed: string;
};

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function InstallOffer({
  title,
  question,
  called,
  index,
  adds,
  className,
  why,
  install,
  next,
  error = words,
  onClose,
}: {
  title: string;
  question: ReactNode;
  /** What the package is called: its label, else its name. */
  called: string;
  /** The index it comes from ("paperboatlab"). */
  index?: string;
  /** What the package adds; undefined while the dry run is read. */
  adds?: readonly OfferedAddon[];
  className?: string;
  /** What keeps it from this computer, said before it is tried. */
  why?: string;
  /** Installs it as every install does; it says its latest line, and rejects when it fails or is cancelled. */
  install: (line: (text: string) => void) => Promise<void>;
  next?: OfferNext;
  /** An error's words. */
  error?: (cause: unknown, step: "install" | "next") => string;
  onClose: () => void;
}) {
  const running = useRef(false);
  const [doing, setDoing] = useState<"install" | "next">();
  const [installed, setInstalled] = useState(false);
  const [line, setLine] = useState("");
  const [failure, setFailure] = useState(why ? `Can't be installed yet: ${why}` : "");

  const accept = async () => {
    if (running.current) return;
    running.current = true;
    setFailure("");
    let step: "install" | "next" = installed ? "next" : "install";
    try {
      setDoing(step);
      if (!installed) {
        await install(setLine);
        setInstalled(true);
      }
      if (next) {
        setDoing((step = "next"));
        await next.run();
      }
      onClose();
    } catch (e) {
      let said = "";
      try {
        said = error(e, step);
      } catch {
        // the app's own words failed: the error's
      }
      setFailure((step === "install" ? "Install failed: " : (next?.failed ?? "")) + (said || words(e)));
    } finally {
      running.current = false;
      setDoing(undefined);
      setLine("");
    }
  };
  const ok = () => {
    if (doing) return doing === "install" ? "Installing…" : next!.doing;
    return !next ? "Install" : installed ? next.alone : next.both;
  };
  return (
    <PackageOffer
      title={title}
      className={className}
      question={
        <>
          {question}
          {failure && (
            <span className="offer-failure" role="alert">
              {failure}
            </span>
          )}
        </>
      }
      rows={adds?.map((a) => [a.what, a.name] as const)}
      rowsLabel={`What ${called} adds`}
      foot={line || (index ? `From ${index}'s index` : undefined)}
      ok={ok()}
      busy={!!doing}
      onOk={() => void accept()}
      onNo={() => !running.current && onClose()}
    />
  );
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The offer for what Ctrl K lists as not installed (`listItems`): `ask` opens it, `element` is its window. */
export function useInstallOffer({
  plan,
  install,
  show,
}: {
  /** What installing it would add, by its dry run (`package install <name> --dry-run --json`). */
  plan: (pkg: string) => Promise<unknown>;
  /** `version`: the one the window names; "" while the dry run hasn't said, or can't. */
  install: (pkg: string, version: string, line: (text: string) => void) => Promise<unknown>;
  /** The window's toasts. */
  show: (news: ToastNews) => unknown;
}): { ask: (o: ToInstall) => void; element: ReactNode } {
  const [at, setAt] = useState<{ n: number; o: ToInstall; label?: string; version?: string; adds?: OfferedAddon[] }>();
  const count = useRef(0);
  const ask = (o: ToInstall) => {
    const n = ++count.current;
    setAt({ n, o });
    const said = (p: unknown) =>
      setAt((x) =>
        x?.n === n ? { ...x, label: offeredLabel(p), version: offeredVersion(p), adds: offeredAddons(p) } : x,
      );
    plan(o.package).then(said, () => said(undefined));
  };
  if (!at) return { ask, element: null };
  const { row, package: pkg, use } = at.o;
  // a package's own row has its label; else the dry run says it
  const called = at.label ?? (row.kind === "package" ? row.label : pkg);
  const versioned = at.version ? `${called} ${at.version}` : called;
  const named = <b>{versioned}</b>;
  const next = use && {
    run: () => use.run(row),
    both: `Install and ${use.verb}`,
    alone: capital(use.verb),
    doing: use.doing,
    failed: "Installed, but the next step failed: ",
  };
  return {
    ask,
    element: (
      <InstallOffer
        key={at.n}
        title={use ? `${capital(use.verb)} ${row.label}?` : `Install ${called}?`}
        question={
          row.kind === "package" ? (
            <>You don't have the package {named}. Install it?</>
          ) : (
            <>
              <b>{row.label}</b> is {use ? `${use.is} ` : ""}in the package {named}, which you don't have.{" "}
              {use ? `Install it, then ${use.verb} ${use.is.replace(/^an? /, "the ")}?` : "Install the package?"}
              {use?.also && ` ${use.also}`}
            </>
          )
        }
        why={row.why}
        called={called}
        adds={at.adds}
        install={async (line) => {
          await install(pkg, at.version ?? "", line);
          show(kitToast("kit.msg.offer-installed", { package: versioned }));
        }}
        next={next}
        onClose={() => setAt(undefined)}
      />
    ),
  };
}
