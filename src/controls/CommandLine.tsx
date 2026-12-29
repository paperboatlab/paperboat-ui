// A command for a terminal, with Copy: the Export dialog's, and wherever an app says what to run. It shows whole,
// wraps where it is long, and a click selects all of it.
import { useState } from "react";
import { copyText } from "../plainHttp.ts";
import { Key } from "./Key.tsx";

/** `lead`: what stands before it ("In a terminal"). `copy={false}`: its Copy is elsewhere, among the keys of the line
 *  it stands in. */
export function CommandLine({ command, lead, copy = true }: { command: string; lead?: string; copy?: boolean }) {
  // the command that was copied: another one says Copy again
  const [copied, setCopied] = useState("");
  const done = copied === command;
  const press = () =>
    void copyText(command).then((ok) => {
      if (!ok) return;
      setCopied(command);
      setTimeout(() => setCopied(""), 1500);
    });
  // spans: it also stands in a line's words and a setting's hint
  return (
    <span className="pb-command">
      {lead && <span>{lead}</span>}
      <code>{command}</code>
      {copy && (
        <Key kind="quiet" size="sm" icon={done ? "check" : "copy"} onClick={press}>
          {done ? "Copied" : "Copy"}
        </Key>
      )}
    </span>
  );
}
