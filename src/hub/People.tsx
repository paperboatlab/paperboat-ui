// The People tab of a hub on a server: who belongs to it and where they are, what each may do, and the host's
// invitations. A guest sees who is there and nothing to change.
import { useState } from "react";
import { Key, RemoveKey } from "../controls/Key.tsx";
import { Select } from "../controls/Select.tsx";
import { AskDialog, type Ask } from "../dialogs/AskDialog.tsx";
import { Banner } from "../feedback/Banner.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { MenuKey } from "../menus/Menu.tsx";
import { PersonDisc } from "../people/PersonDisc.tsx";
import { CopyLinkKey } from "./Invitation.tsx";
import {
  ACCESS_OPTIONS,
  accessName,
  invitationLine,
  isHost,
  listedInvitations,
  personName,
  placeOf,
  type HubPerson,
} from "./peopleModel.ts";
import type { HubPeopleState } from "./useHubPeople.ts";

/** `hub`: the hub's name. `people`: what `useHubPeople` holds for it. */
export function HubPeopleTab({ hub, people }: { hub: string; people: HubPeopleState }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  // somebody taken out who came with a link for several people: it still lets people in, them too
  const [left, setLeft] = useState<{ name: string; invitation: string }>();
  const { data, gone, error, actions } = people;
  if (gone)
    return (
      <div className="detail-card pb-people-gone">
        <p>{gone.by} has taken you out of this hub.</p>
        <p>To come back, ask for a new invitation.</p>
      </div>
    );
  if (!data)
    return (
      <div className="empty-state">
        {error ?? (
          <>
            <Spinner /> reading the people
          </>
        )}
      </div>
    );
  const host = isHost(data);
  const names = data.people.map((p) => personName(p, data.me));
  const invitations = host ? listedInvitations(data, people.held) : [];
  const remove = (p: HubPerson) => {
    // a link for several people that somebody came with lets them in again, until it is taken back
    const back = data.invitations.some((i) => i.id === p.came && i.many)
      ? `. The link ${p.name} came with is for several people and lets ${p.name} back in until you take it back`
      : " and needs a new invitation to come back";
    setAsk({
      title: `Remove ${p.name}`,
      note: `${p.name} leaves ${hub} at once${back}. What ${p.name} wrote stays.`,
      ok: "Remove",
      danger: true,
      run: async () => {
        const link = await actions.remove(p.id);
        setLeft(link && { name: p.name, invitation: link.id });
      },
    });
  };
  return (
    <>
      {left && invitations.some((i) => i.id === left.invitation) && (
        <Banner
          className="pb-people-left"
          keys={
            <>
              <Key size="sm" onClick={() => void actions.takeBack(left.invitation)}>
                Take it back
              </Key>
              <RemoveKey label="Dismiss" onClick={() => setLeft(undefined)} />
            </>
          }
        >
          The link {left.name} came with still lets people in.
        </Banner>
      )}
      <div className="detail-card">
        <ul className="pb-people-list" aria-label="People">
          {data.people.map((p) => {
            const name = personName(p, data.me);
            return (
              <li className="pb-people-row" key={p.id}>
                <PersonDisc name={name} color={p.color} others={names} state={p.here.length ? "here" : "away"} />
                <span className="pb-people-name">
                  <span>
                    <b>{name}</b>
                    {p.id === data.me && p.name && <i> you</i>}
                  </span>
                  <small>{placeOf(p)}</small>
                </span>
                {/* together, under the name where the line has no room for both */}
                <span className="pb-people-keys">
                  {p.role === "host" ? (
                    <span className="pb-people-may">Host</span>
                  ) : host ? (
                    <Select
                      label={`${name} may`}
                      size="sm"
                      value={p.may}
                      options={ACCESS_OPTIONS}
                      onChange={(may) => void actions.setMay(p.id, may)}
                    />
                  ) : (
                    <span className="pb-people-may">{accessName(p.may)}</span>
                  )}
                  {host &&
                    (p.role === "host" ? (
                      <span className="pb-people-end" />
                    ) : (
                      <MenuKey
                        menu={name}
                        size="sm"
                        kind="quiet"
                        round
                        icon="kebab-vertical"
                        label={`${name}: more`}
                        align="end"
                        items={[{ id: "remove", label: "Remove…", icon: "trash", run: () => remove(p) }]}
                      />
                    ))}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      {invitations.length > 0 && (
        <div className="detail-card">
          <div className="detail-card-head">
            <b>Invitations</b>
          </div>
          <ul className="pb-people-list" aria-label="Invitations">
            {invitations.map((i) => (
              <li className="pb-people-row" key={i.id}>
                <span className="pb-people-invite" aria-hidden="true">
                  <Icon name="person" />
                </span>
                <span className="pb-people-name">
                  <span>
                    <b>{i.many ? "Several people" : "One person"}</b>
                  </span>
                  <small>{invitationLine(i)}</small>
                </span>
                <span className="pb-people-keys">
                  <CopyLinkKey small link={i.link} />
                  <Key
                    size="sm"
                    kind="quiet"
                    round
                    icon="trash"
                    label="Take back"
                    onClick={() => void actions.takeBack(i.id)}
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {ask && <AskDialog ask={ask} onClose={() => setAsk(null)} />}
    </>
  );
}
