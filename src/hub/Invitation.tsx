// Invite to a hub on a server: the key that only the host has, and the Invitation window it opens. The invitation is
// valid as soon as the window is open, and stays only if its link was copied, somebody joined with it or its QR code
// was read; a window closed without any of these takes it back.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Segmented } from "../controls/controls.tsx";
import { Key } from "../controls/Key.tsx";
import { Select } from "../controls/Select.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import { useLatest } from "../hooks/useLatest.ts";
import { Spinner } from "../icons/Spinner.tsx";
import { qrSvg } from "../qr.js";
import {
  ACCESS_OPTIONS,
  isHost,
  newPeople,
  untilOptions,
  type HubInvitation,
  type InvitationAsk,
} from "./peopleModel.ts";
import type { HubPeopleState } from "./useHubPeople.ts";

/** Puts `text` on the clipboard and says whether it got there, also on a page served over plain http (a server on a home
 *  network), which has no `navigator.clipboard`. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const from = document.activeElement as HTMLElement | null;
    const box = document.createElement("textarea");
    box.value = text;
    box.readOnly = true;
    box.style.position = "fixed";
    box.style.opacity = "0";
    // inside the dialog it is asked from, which keeps the focus to itself
    (from?.closest(".dialog") ?? document.body).append(box);
    box.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {}
    box.remove();
    from?.focus();
    return copied;
  }
}

/** **Copy link**, which says Copied for a moment. */
export function CopyLinkKey({
  link,
  small,
  primary,
  disabled,
  onCopied,
}: {
  link?: string;
  small?: boolean;
  primary?: boolean;
  disabled?: boolean;
  onCopied?: () => void;
}) {
  const [said, setSaid] = useState<"copied" | "failed">();
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(undefined), 1800);
    return () => clearTimeout(timer);
  }, [said]);
  return (
    <Key
      size={small ? "sm" : undefined}
      kind={primary ? "primary" : undefined}
      icon={said === "copied" ? "check" : "copy"}
      className="pb-copy-link"
      disabled={disabled || !link}
      onClick={() =>
        void copyText(link!).then((ok) => {
          setSaid(ok ? "copied" : "failed");
          if (ok) onCopied?.();
        })
      }
    >
      {said === "copied" ? "Copied" : said === "failed" ? "Couldn't copy" : "Copy link"}
    </Key>
  );
}

/** A link's QR code: dark on white in both themes, as cameras read it. */
function LinkCode({ link }: { link?: string }) {
  const code = useMemo(() => (link ? qrSvg(link) : undefined), [link]);
  return (
    <div className="pb-invite-qr">
      {code && (
        <svg viewBox={code.viewBox} shapeRendering="crispEdges" role="img" aria-label="The link as a QR code">
          <path d={code.path} />
        </svg>
      )}
    </div>
  );
}

/** The Invitation window: what the link is for, what it lets somebody do and for how long, the link and its QR code. */
export function HubInvitationDialog({ people, onClose }: { people: HubPeopleState; onClose: () => void }) {
  const [ask, setAsk] = useState<InvitationAsk>({ many: false, may: "edit", days: 7 });
  const [made, setMade] = useState<HubInvitation>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [untils] = useState(() => untilOptions());
  const [before] = useState(() => new Set(people.data?.people.map((p) => p.id)));
  const latest = useLatest(people);
  const asked = useLatest(ask);
  const copied = useRef(false);

  // the invitation is made as the window opens (`attempt`: again, when it could not be)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each attempt; the rest is read as it is then
  useEffect(() => {
    let open = true;
    let mine: HubInvitation | undefined;
    copied.current = false;
    // the hub it is made for, whatever the app has open by the time it closes
    const { refresh, actions, hold } = latest.current;
    // the window closed: the link goes unless it was copied, used or read
    const drop = async (i: HubInvitation) => {
      if (!copied.current) {
        const data = await refresh();
        const now = data
          ? data.invitations.find((x) => x.id === i.id)
          : (latest.current.data?.invitations.find((x) => x.id === i.id) ?? i);
        if (now && !now.looked && !now.used) await actions.takeBack(i.id);
      }
      hold(i.id, false);
    };
    // the page closed under the window: what is known now decides, and the request outlives the page
    const leaving = (e: PageTransitionEvent) => {
      if (e.persisted || !mine || copied.current) return;
      const now = latest.current.data?.invitations.find((x) => x.id === mine!.id) ?? mine;
      if (!now.looked && !now.used) void actions.takeBack(mine.id);
    };
    window.addEventListener("pagehide", leaving);
    actions.invite(asked.current).then(
      (i) => {
        hold(i.id, true);
        if (!open) return drop(i);
        mine = i;
        setMade(i);
      },
      () => open && setFailed(true),
    );
    return () => {
      open = false;
      window.removeEventListener("pagehide", leaving);
      if (mine) void drop(mine);
    };
  }, [attempt]);

  const live = made && (people.data?.invitations.find((i) => i.id === made.id) ?? made);
  const taken = !ask.many && !!live?.used;
  const joined = people.data && newPeople(before, people.data)[0]?.name;
  const set = (next: Partial<InvitationAsk>) => {
    if (!made) return;
    const was = ask;
    setAsk({ ...ask, ...next });
    people.actions.change(made.id, next).then(setMade, () => setAsk(was));
  };

  return (
    <Dialog
      title="Invitation"
      className="pb-invite-dialog"
      focus='[role="radio"][aria-checked="true"]'
      onClose={onClose}
      foot={
        taken ? `${joined ?? "Somebody"} has joined with it.` : failed ? "Couldn't make the invitation." : undefined
      }
      actions={
        <>
          {failed ? (
            <Key
              kind="primary"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </Key>
          ) : (
            <CopyLinkKey
              primary
              link={made?.link}
              disabled={taken}
              onCopied={() => {
                copied.current = true;
              }}
            />
          )}
          <Key shortcut="Esc" onClick={onClose}>
            Done
          </Key>
        </>
      }
    >
      <div className="pb-invite">
        <div className="pb-invite-form">
          <span className="pb-invite-label">For</span>
          <span>
            <Segmented
              label="For"
              disabled={taken}
              value={ask.many ? "many" : "one"}
              options={[
                { value: "one", label: "One person" },
                { value: "many", label: "Several people" },
              ]}
              onChange={(v) => set({ many: v === "many" })}
            />
          </span>
          <span className="pb-invite-label">May</span>
          <span>
            <Segmented
              label="May"
              disabled={taken}
              value={ask.may}
              options={ACCESS_OPTIONS}
              onChange={(may) => set({ may })}
            />
          </span>
          <span className="pb-invite-label">Until</span>
          <span>
            <Select
              label="Until"
              disabled={taken}
              value={ask.days ?? 7}
              options={untils}
              onChange={(days) => set({ days })}
            />
          </span>
          <span className="pb-invite-label">Link</span>
          <span className="well pb-invite-link">
            {/* copied by hand counts as copied */}
            <code
              onCopy={() => {
                copied.current = true;
              }}
            >
              {made?.link}
            </code>
            {!made && !failed && <Spinner size={12} />}
          </span>
        </div>
        <LinkCode link={made?.link} />
      </div>
    </Dialog>
  );
}

/** **Invite…**, the host's: nobody else gets the key. */
export function HubInvite({ people }: { people: HubPeopleState }) {
  const [open, setOpen] = useState(false);
  if (!people.data || !isHost(people.data)) return null;
  return (
    <>
      <Key size="sm" kind="primary" icon="add" onClick={() => setOpen(true)}>
        Invite…
      </Key>
      {open && createPortal(<HubInvitationDialog people={people} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
