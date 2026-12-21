// A shared people menu for hub and local presence rows. Hosts keep identity, destination and connection wording.
import { MenuKey } from "../menus/Menu.tsx";
import { PersonDisc } from "./PersonDisc.tsx";
import type { FilePerson } from "../files/FileTree.tsx";

/** One visible presence row; a person may have multiple rows for different files or windows. */
export type PeopleMenuRow = {
  /** Stable row key, unique among these rows (for example actor plus file path). */
  key: string;
  /** Stable person identity, distinct from the display name. */
  personId: string;
  /** The initials, colour, state and accessible label for this row. */
  disc: FilePerson;
  /** The host's location and connection wording, including a disconnected time when available. */
  place: string;
  /** A destination the host can open. Missing paths remain visible but disabled. */
  path?: string | null;
};

/** Draw four distinct people and overflow, with accessible menu paths and host-provided status text. */
export function PeopleMenu({ rows, open }: { rows: readonly PeopleMenuRow[]; open: (path: string) => void }) {
  if (!rows.length) return null;
  const byPerson = new Map<string, PeopleMenuRow>();
  for (const row of rows) {
    const previous = byPerson.get(row.personId);
    if (!previous || row.disc.state === "here" || (previous.disc.state === "lost" && row.disc.state === "away"))
      byPerson.set(row.personId, row);
  }
  const visible = [...byPerson.values()];
  return (
    <MenuKey
      menu="People"
      label="People"
      plain
      className="key quiet"
      align="end"
      items={rows.map(({ key, path, place, disc }) => ({
        id: key,
        label: disc.name,
        mark: <PersonDisc {...disc} small />,
        meta: place,
        disabled: !path,
        run: () => path && open(path),
      }))}
    >
      {visible.slice(0, 4).map(({ personId, disc }) => (
        <PersonDisc key={personId} {...disc} />
      ))}
      {visible.length > 4 && "+" + (visible.length - 4)}
    </MenuKey>
  );
}
