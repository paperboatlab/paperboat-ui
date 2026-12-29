// The window whose server is gone (QA of paperboat 0.5.0, U2 and Julix N1): its session stopped, and nothing answers on
// its port (QA of Malachite 0.3.0, N2), or another server does now (the app started again, or another Paperboat's).
// Neither knows anything of the folder this window shows, so the window doesn't carry on with it: it says so within a
// second (a moment's refusal or bad answer is the same server coming back, N3b: eventStream asks again first), and
// offers Reload (the page as the server then serves it, Recent at hand) and, in a Paperboat window, Close window.
// Reload does nothing until something answers at the page's address: with the server still down it would leave the
// window on the browser's error page, without the card or the window's keys (paperboat#539).
// Meanwhile the window takes nothing else (holdWindow, QA K1): no shortcut, menu, search or press of the app's runs,
// so nothing of the old folder is shown or sent to another server. Put it once in the page.
import { useEffect, useState } from "react";
import { Dialog } from "../dialogs/Dialog.tsx";
import { holdWindow } from "../menus/holdKeys.ts";
import { Key } from "../controls/Key.tsx";
import { windowControls } from "../layout/WindowKeys.tsx";
import { answers, onServerReplaced, serverStopped } from "./server.ts";

export function ServerGone({
  app,
  url = "/events",
  reload = () => location.reload(),
}: {
  /** The app's name, as its windows say it: "Julix". */
  app: string;
  /** The page's server, or its servers, by the URLs the page heard them at (eventStream's, heardServer's): another
   *  in the place of any one of them, or none, is enough. */
  url?: string | readonly string[];
  reload?: () => void;
}) {
  const [gone, setGone] = useState<"stopped" | "replaced" | null>(null);
  const again = () => void answers(location.href).then((yes) => yes && reload());
  const urls = typeof url === "string" ? [url] : url,
    key = urls.join(" ");
  useEffect(() => {
    const stops = urls.map((u) =>
      onServerReplaced(() => setGone((g) => g ?? (serverStopped(u) ? "stopped" : "replaced")), u),
    );
    return () => stops.forEach((stop) => stop());
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- the same URLs in a new array
  useEffect(() => {
    if (!gone) return;
    return holdWindow(() => document.querySelector(".dialog.server-gone"), { reload: again });
  }, [!!gone]); // eslint-disable-line react-hooks/exhaustive-deps -- held from the moment it shows, for good
  if (!gone) return null;
  const win = windowControls();
  return (
    <Dialog
      type="question"
      title={`${app} stopped`}
      className="server-gone"
      wait
      onClose={() => {}}
      actions={
        <>
          {win && <Key onClick={() => win.close()}>Close window</Key>}
          <Key kind="primary" onClick={again}>
            Reload
          </Key>
        </>
      }
    >
      {gone === "stopped" ? (
        <p>
          This window's {app} stopped, and nothing answers at its address now. The window can't carry on: reload it once{" "}
          {app} runs again, or close it.
        </p>
      ) : (
        <p>
          This window's {app} stopped, and another server answers at its address now. It knows nothing of what this
          window shows, so the window can't carry on: reload it to open {app} again here, or close it.
        </p>
      )}
    </Dialog>
  );
}
