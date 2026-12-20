// The offer and ordered install/open steps for an example in a package the person doesn't have.
import { useRef, useState } from "react";
import type { OfferedAddon } from "../commands/commands.ts";
import { PackageOffer } from "./PackageOffer.tsx";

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

type ExampleOfferBaseProps = {
  /** The example's name. */
  name: string;
  pkg: string;
  version?: string;
  /** The index it comes from ("paperboatlab"). */
  index?: string;
  /** What the package adds; undefined while the dry run is read. */
  adds?: OfferedAddon[];
  onClose: () => void;
};

/** Props for the legacy callback flow or the common install-then-open adapter flow. */
export type ExampleOfferProps = ExampleOfferBaseProps &
  ({ adapter: ExampleOfferAdapter; onInstall?: never } | { adapter?: undefined; onInstall: () => void });

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ExampleOffer({ name, pkg, version, index, adds, adapter, onInstall, onClose }: ExampleOfferProps) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<ExampleOfferStep>("install");
  const [installed, setInstalled] = useState(false);
  const [failure, setFailure] = useState<{ step: ExampleOfferStep; message: string }>();

  const accept = async () => {
    if (running.current) return;
    if (!adapter) {
      onClose();
      onInstall();
      return;
    }
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    let at: ExampleOfferStep = installed ? "open" : "install";
    try {
      if (!installed) {
        at = "install";
        setStep(at);
        await adapter.install();
        setInstalled(true);
      }
      at = "open";
      setStep(at);
      await adapter.open();
      onClose();
    } catch (e) {
      let message: string;
      try {
        message = adapter.error?.(e, at) || words(e);
      } catch {
        message = words(e);
      }
      setFailure({ step: at, message });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const cancel = () => {
    if (!running.current) onClose();
  };
  const error = failure
    ? failure.step === "install"
      ? "Install failed: " + failure.message
      : "Installed, but the example could not open: " + failure.message
    : undefined;

  return (
    <PackageOffer
      title={"Open " + name + "?"}
      className="example-offer"
      question={
        <>
          <b>{name}</b> is an example in the package{" "}
          <b>
            {pkg}
            {version ? " " + version : ""}
          </b>
          , which you don't have. Install it, then open the example?
          {error && (
            <span className="offer-failure" role="alert">
              {error}
            </span>
          )}
        </>
      }
      rows={adds?.map((a) => [a.what, a.name] as const)}
      rowsLabel={"What " + pkg + " adds"}
      foot={index ? "From " + index + "'s index" : undefined}
      ok={busy ? (step === "install" ? "Installing…" : "Opening…") : installed ? "Open example" : "Install and open"}
      busy={busy}
      onOk={() => void accept()}
      onNo={cancel}
    />
  );
}
