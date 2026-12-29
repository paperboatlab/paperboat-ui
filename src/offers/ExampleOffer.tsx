// The offer of an example in a package the person doesn't have: install the package, then open the example.
import type { OfferedAddon } from "../commands/commands.ts";
import { InstallOffer } from "./InstallOffer.tsx";

/** Which app operation failed after a person accepted the offer. */
export type ExampleOfferStep = "install" | "open";

/** App-owned operations for installing a package and opening its example read-only. */
export type ExampleOfferAdapter = {
  /** Run the app's normal package install flow; reject on failure or cancellation. */
  install: () => Promise<void>;
  /** Open the example with the app's existing read-only behavior. */
  open: () => Promise<void>;
  /** Turn an app error into words for the offer. Defaults to Error.message or String(error). */
  error?: (cause: unknown, step: ExampleOfferStep) => string;
};

export type ExampleOfferProps = {
  /** The example's name. */
  name: string;
  pkg: string;
  /** The package's label, when known: it is called by that, else by `pkg`. */
  label?: string;
  version?: string;
  /** The index it comes from ("paperboatlab"). */
  index?: string;
  /** What the package adds; undefined while the dry run is read. */
  adds?: OfferedAddon[];
  adapter: ExampleOfferAdapter;
  onClose: () => void;
};

export function ExampleOffer({ name, pkg, label, version, index, adds, adapter, onClose }: ExampleOfferProps) {
  const called = label || pkg;
  return (
    <InstallOffer
      title={`Open ${name}?`}
      className="example-offer"
      question={
        <>
          <b>{name}</b> is an example in the package <b>{version ? `${called} ${version}` : called}</b>, which you don't
          have.
          Install it, then open the example?
        </>
      }
      called={called}
      index={index}
      adds={adds}
      install={adapter.install}
      next={{
        run: adapter.open,
        both: "Install and open",
        alone: "Open example",
        doing: "Opening…",
        failed: "Installed, but the example could not open: ",
      }}
      error={adapter.error && ((e, step) => adapter.error!(e, step === "next" ? "open" : step))}
      onClose={onClose}
    />
  );
}
