// The window whose server is gone (QA of paperboat 0.5.0, U2 and Julix N1): its session stopped, and another server
// answers on its port now (the app started again, or another Paperboat's). That one knows nothing of the folder this
// window shows, so the window doesn't carry on with it: it says so, and offers Reload (the page as that server
// serves it, Recent at hand) and, in a Paperboat window, Close window. Nothing until then. Put it once in the page.
import { useEffect, useState } from "react";
import { Dialog } from "../Dialog.tsx";
import { Key } from "../Key.tsx";
import { windowControls } from "../WindowKeys.tsx";
import { onServerReplaced } from "./settings.ts";

export function ServerGone({ app, url = "/events", reload = () => location.reload() }: {
  /** The app's name, as its windows say it: "Julix". */
  app: string;
  /** The page's server, or its servers, by the URLs the page heard them at (eventStream's, heardServer's): another
   *  in the place of any one of them is enough. */
  url?: string | readonly string[];
  reload?: () => void;
}) {
  const [gone, setGone] = useState(false);
  const urls = typeof url === "string" ? [url] : url, key = urls.join(" ");
  useEffect(() => {
    const stops = urls.map((u) => onServerReplaced(() => setGone(true), u));
    return () => stops.forEach((stop) => stop());
  }, [key]);  // eslint-disable-line react-hooks/exhaustive-deps -- the same URLs in a new array
  if (!gone) return null;
  const win = windowControls();
  return (
    <Dialog title={`${app} stopped`} wait onClose={() => {}}
      actions={<><Key kind="primary" onClick={reload}>Reload</Key>{win && <Key onClick={() => win.close()}>Close window</Key>}</>}>
      <p>This window's {app} stopped, and another server answers at its address now. It knows nothing of what this
        window shows, so the window can't carry on: reload it to open {app} again here, or close it.</p>
    </Dialog>
  );
}
