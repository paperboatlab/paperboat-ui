// The line over a file that is in the trash or deleted while it is open (paperboat-ui#826): what happened to it, and
// what can be done with the text that is still in the window. The app says what each key does; a key it gives nothing
// for isn't shown.
import { Key } from "../controls/Key.tsx";
import { Banner } from "../feedback/Banner.tsx";
import { goneTitle } from "./goneBannerModel.ts";

export function GoneBanner({
  onRestore,
  onSaveAs,
  onDownload,
  why,
  className,
}: {
  /** The trash has it: Restore, and "Moved to the trash". Without it, "This file is no longer there". */
  onRestore?: () => void;
  onSaveAs?: () => void;
  onDownload?: () => void;
  /** Said in place of the usual words: why Restore didn't work. */
  why?: string;
  className?: string;
}) {
  const keys = [
    { label: "Restore", run: onRestore },
    { label: "Save as…", run: onSaveAs },
    { label: "Download copy", run: onDownload },
  ].filter((k) => k.run);
  return (
    <Banner
      className={className}
      keys={
        keys.length
          ? keys.map(({ label, run }) => (
              <Key key={label} size="sm" onClick={run}>
                {label}
              </Key>
            ))
          : undefined
      }
    >
      {why || goneTitle(!!onRestore)}
    </Banner>
  );
}
