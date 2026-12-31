// An example of a package that isn't installed (paperboat#296), from asking to open it to opening it after the
// install: what every app does around ExampleOffer (paperboat-ui#369). One that needs a newer app, or Paperboat first,
// is offered with AppOffer (paperboat#1254). The app gives its own calls and messages, and draws the offer the hook
// gives.
import { createElement, type ReactNode, useRef, useState } from "react";
import { type Example, installOffer, offeredAddons, type OfferedAddon, offeredLabel } from "../commands/commands.ts";
import { kitToast } from "../feedback/catalogue.ts";
import { withDetails } from "../feedback/details.ts";
import type { ToastNews } from "../feedback/toastModel.ts";
import type { useToasts } from "../feedback/Toasts.tsx";
import { shell } from "../workspace/workspaceModel.ts";
import { AppOffer } from "./AppOffer.tsx";
import { appOffer, reopenEnds, type NeedsApp, type Reopens } from "./appOfferModel.ts";
import { ExampleOffer, type ExampleOfferAdapter } from "./ExampleOffer.tsx";

/** An example offered with the package to install for it; `adds` and the package's `label` once the install's dry run
 *  says. */
export type OfferedExample = {
  id: string;
  name: string;
  pkg: string;
  label?: string;
  version?: string;
  index?: string;
  adds?: OfferedAddon[];
  /** Another one for every offer: ExampleOffer's React key. */
  key: number;
};

type Show = ReturnType<typeof useToasts>["show"];
type Said = Omit<Parameters<Show>[0], "id" | "state">;

export function useExampleOffer({
  examples,
  open,
  plan,
  install,
  show,
  said,
  failed,
  app,
}: {
  /** The app's examples: an offered one's name, and its version when the answer names none. */
  examples: readonly Example[];
  /** Opens it, read only. A rejection, or an answer, that says what to install (`installOffer`) offers the package. */
  open: (id: string) => Promise<unknown>;
  /** The install's dry run. */
  plan: (pkg: string) => Promise<unknown>;
  /** The app's install to its end, and its examples read again; `line` shows what it is doing. */
  install: (offer: OfferedExample, line: (text: string) => void) => Promise<unknown>;
  show: Show;
  /** The install's toasts, in the app's words. */
  said: {
    installing: (offer: OfferedExample, line?: string) => Said;
    installed: (offer: OfferedExample) => Said;
    notInstalled: (offer: OfferedExample, cause: unknown) => Said;
  };
  /** It couldn't be opened, and no package would help. */
  failed: (cause: unknown) => void;
  /** This app, for an example that needs a newer one, or Paperboat first: `open` opens the Launcher on what is needed
   *  (its update of Paperboat where `needs.paperboat`, else the app). A shared hub's guest gets no key. Without this, such
   *  an example is `failed`. */
  app?: {
    guest?: boolean;
    open: (needs: NeedsApp) => void;
    /** Where Paperboat can close this app and open it again (a window of the Launcher): `plan` is the dry run of the
     *  install or update with `--reopen`, `run` does it, the example to open afterwards with it. A Paperboat too old
     *  for it, whose dry run fails or has no `ends`, leaves the key that opens the Launcher. */
    reopen?: {
      /** This app's id. */
      app: string;
      plan: (needs: NeedsApp) => Promise<unknown>;
      run: (needs: NeedsApp, example: string) => Promise<unknown>;
      /** Something is still calculating here. */
      working?: () => boolean;
    };
  };
}): {
  /** The offer's dialog, while one is asked for: the app draws it, inside its own help id. */
  offer: ReactNode;
  /** Offers to install the package of an example you don't have, as `exampleCommands` or `usePaperboatRows` gives it. */
  offerExample: (example: Pick<Example, "id" | "name" | "package" | "version" | "index">) => void;
  /** Opens `id`; one that needs a package is offered. */
  openExample: (id: string) => Promise<void>;
} {
  const [offer, setOffer] = useState<OfferedExample | null>(null);
  const [newer, setNewer] = useState<{ needs: NeedsApp; id: string; reopen?: Reopens } | null>(null);
  const offers = useRef(0);
  const ask = (o: Omit<OfferedExample, "key" | "adds" | "label">) => {
    const key = ++offers.current;
    setNewer(null);
    setOffer({ ...o, key });
    const said = (adds: OfferedAddon[], label?: string) =>
      setOffer((x) => (x?.key === key ? { ...x, adds, label } : x));
    plan(o.pkg).then(
      (p) => said(offeredAddons(p), offeredLabel(p)),
      () => said([]),
    );
  };
  /** Opens `id`; gives the package still to install, if any. An answer that names one, or a newer app, offers that. */
  const tryOpen = async (id: string, name?: string): Promise<string | undefined> => {
    let answer: unknown;
    try {
      answer = await open(id);
    } catch (e) {
      if (!installOffer(e) && !(app && appOffer(e))) throw e;
      answer = e;
    }
    const said = installOffer(answer);
    if (!said) {
      const needs = app && appOffer(answer);
      if (needs) {
        const can = !app.guest && !needs.paperboat ? app.reopen : undefined;
        const ends = can && reopenEnds(await can.plan(needs).catch(() => null));
        setOffer(null);
        setNewer({
          needs,
          id,
          ...(can && ends && { reopen: { self: needs.app === can.app, ends, working: can.working?.() } }),
        });
      }
      return undefined;
    }
    const example = examples.find((x) => x.id === id);
    ask({
      id,
      name: example?.name ?? name ?? id.split("/").pop()!,
      pkg: said.package,
      version: said.version || example?.version || undefined,
      index: example?.index,
    });
    return said.package;
  };
  const openExample = (id: string) =>
    tryOpen(id).then(
      () => {},
      (e) => failed(e),
    );
  /** ExampleOffer's two steps for one offer. */
  const adapter = (o: OfferedExample): ExampleOfferAdapter => ({
    install: async () => {
      const id = show({ ...said.installing(o), state: "working" });
      try {
        await install(o, (line) => show({ ...said.installing(o, line), id, state: "working" }));
        show({ ...said.installed(o), id });
      } catch (e) {
        show({ state: "failed", ...said.notInstalled(o, e), id });
        throw e;
      }
    },
    open: async () => {
      let still: string | undefined;
      try {
        still = await tryOpen(o.id, o.name);
      } catch (e) {
        failed(e);
        throw e;
      }
      // another package is offered now, in place of this one
      if (still) throw new Error(`${o.name} still needs ${still} to open`);
    },
  });
  const appAsked =
    newer &&
    createElement(AppOffer, {
      needs: newer.needs,
      inApp: true,
      guest: app?.guest,
      paperboatKey: "Update Paperboat",
      ...(newer.reopen && { reopen: newer.reopen }),
      onOk: () => {
        setNewer(null);
        if (newer.reopen) void app?.reopen?.run(newer.needs, newer.id).catch(failed);
        else app?.open(newer.needs);
      },
      onClose: () => setNewer(null),
    });
  return {
    offer: offer
      ? createElement(ExampleOffer, {
          key: offer.key,
          name: offer.name,
          pkg: offer.pkg,
          label: offer.label,
          version: offer.version,
          index: offer.index,
          adds: offer.adds,
          adapter: adapter(offer),
          onClose: () => setOffer(null),
        })
      : appAsked,
    offerExample: (e) =>
      ask({
        id: e.id,
        name: e.name,
        pkg: e.package!,
        version: e.version ?? undefined,
        index: e.index,
      }),
    openExample,
  };
}

/** An example is copied, said the same in every app: to a folder of yours, where the copy opens in a new window, or into
 *  the shared hub a guest is in. `path` is where it is, as a person reads it. */
export const exampleCopied = (name: string, path: string, into: "folder" | "hub" = "folder") =>
  kitToast(into === "hub" ? "kit.msg.example-in-hub" : "kit.msg.example-copied", { name, path });

/** An example isn't copied, and why: the first line of it, with Details for all, and the server's own Learn more when
 *  the refusal names one. */
export function exampleNotCopied(name: string, cause: unknown): ToastNews {
  const e = cause as (Error & { help?: string; msg?: string }) | undefined;
  return {
    ...withDetails(e?.message ?? String(cause), (error) => kitToast("kit.msg.example-not-copied", { name, error })),
    ...(e?.help ? { help: e.help, ...(e.msg ? { msg: e.msg } : {}) } : {}),
  };
}

/** An example banner's Copy: into `from`, the folder the example was opened from (or one the app asked for), else into
 *  one picked as Open folder… picks it, else `ask`ed by the app, which calls this again with what was typed. It says how
 *  the copy went. A guest's copy into a shared hub is the app's own to make, with the two above. */
export function copyExampleTo({
  name,
  from,
  copy,
  ask,
  show,
}: {
  /** The example's name. */
  name: string;
  from?: string | null;
  /** Copies it into `to` and opens the copy; answers where the copy is, as a person reads it. */
  copy: (to: string) => Promise<string>;
  ask: () => void;
  show: Show;
}) {
  const failed = (cause: unknown) => show(exampleNotCopied(name, cause));
  const into = (to: string) => void copy(to).then((path) => show(exampleCopied(name, path)), failed);
  if (from) return into(from);
  const system = shell();
  if (!system) return ask();
  system.pickFolder("Copy the example to").then((to) => to && into(to), failed);
}
