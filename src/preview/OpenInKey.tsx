// The key that opens a file in the app it belongs to, with that app's mark: in the preview window's head, and on any
// bar above another app's file (a preview tab's).
import { Key } from "../controls/Key.tsx";
import { TileMark } from "../icons/TileMark.tsx";

export function OpenInKey({ app, label, onClick }: { app: string; label: string; onClick: () => void }) {
  return (
    <Key size="sm" kind="primary" className="pb-open-in" onClick={onClick}>
      <TileMark app={app} />
      <span>Open in {label}</span>
    </Key>
  );
}
