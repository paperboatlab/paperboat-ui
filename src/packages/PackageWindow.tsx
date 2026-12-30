// The window every app opens its package manager in: the shared Dialog, tall, titled with the
// bootstrapped runtime's version tags. The package manager is opened rarely, so it gets no tab
// or dock of its own.
import type { ReactNode } from "react";
import { Dialog } from "../dialogs/Dialog.tsx";
import { DialogWork } from "../dialogs/windowSlots.tsx";
import { Panel } from "../layout/Panel.tsx";

export function PackageWindow({
  title,
  tags = [],
  onClose,
  children,
}: {
  title: string;
  /** Short facts in the head: the runtime and its version, say. */
  tags?: (string | false | undefined | null)[];
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog type="finder" title={title} tags={tags} onClose={onClose}>
      <DialogWork>
        <Panel name={title} showName={false} fill>
          <div className="pb-package-window">{children}</div>
        </Panel>
      </DialogWork>
    </Dialog>
  );
}
