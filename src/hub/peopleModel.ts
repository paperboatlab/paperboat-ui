// The people of a hub on a server, as the Paperboat that shares it answers (`GET <hub>auth/people`), and what their
// windows say of them. No React, no DOM: hubPeople.ts asks, People.tsx and Invitation.tsx draw.
import { appName } from "../help/aboutModel.ts";
import { shortWhen } from "../values/when.ts";

/** What somebody may do in a hub: read and write everything in it, or that and run code. */
export type Access = "edit" | "run";

export type HubPerson = {
  id: string;
  name: string;
  /** Their colour's number, from 1; the host's is 1. */
  color: number;
  role: "host" | "guest";
  may: Access;
  /** Where they are now, one for each window of theirs; none: they aren't here. */
  here: readonly { app: string; file: string | null }[];
  /** When they were last here. */
  seen?: string;
  via?: "app" | "browser";
  /** For the host: the invitation they came with, while it is there (a link for one person that was used, too). */
  came?: string;
};

/** How long a link works: a day, a week, thirty days, or until it is taken back. */
export type InvitationDays = 1 | 7 | 30 | null;

export type HubInvitation = {
  id: string;
  /** The whole link. */
  link: string;
  /** For several people, or for one (works once). */
  many: boolean;
  may: Access;
  /** The last moment it works (ISO), or null: until it is taken back. */
  until: string | null;
  /** How many people joined with it. */
  used: number;
  /** Somebody who isn't in the hub opened it (or read its QR code). */
  looked: boolean;
};

export type InvitationAsk = { many: boolean; may: Access; days: InvitationDays };

/** `me` is the viewer's person id; `invitations` are the host's only (empty for a guest), and only the open ones: a
 *  link for one person that was used isn't among them (`came` says who used it). */
export type HubPeopleData = {
  me: string;
  people: readonly HubPerson[];
  invitations: readonly HubInvitation[];
};

export const ACCESS_OPTIONS: { value: Access; label: string }[] = [
  { value: "edit", label: "Edit" },
  { value: "run", label: "Edit and run code" },
];

export const accessName = (may: Access) => ACCESS_OPTIONS.find((o) => o.value === may)?.label ?? may;

/** Whether the viewer is the host, who alone may change anything. */
export const isHost = (data: HubPeopleData) => data.people.some((p) => p.id === data.me && p.role === "host");

/** A person's name; the host before anybody used a host link has none yet. */
export const personName = (p: HubPerson, me: string) => p.name || (p.id === me ? "You" : "Host");

/** The hub's own page is no app somebody is "in". */
const HUB_PAGES = new Set(["paperboat", "launcher", ""]);

const listed = (words: string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** The line under a person's name: "in Malachite", "in the hub", or when they were last here. */
export function placeOf(p: HubPerson, now = new Date()): string {
  if (p.here.length) {
    const apps = [...new Set(p.here.map((h) => h.app).filter((a) => !HUB_PAGES.has(a)))];
    return apps.length ? `in ${listed(apps.map((a) => appName(a as Parameters<typeof appName>[0])))}` : "in the hub";
  }
  const when = p.seen ? shortWhen(p.seen, { now }) : "";
  return when ? `last here ${when}` : "not here";
}

const DAY = 86_400_000;
/** "1 January" */
const dayName = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });

/** "until 1 January", "until tomorrow" */
export function untilText(until: string | null, now = new Date()): string {
  const end = until === null ? null : new Date(until);
  if (!end || Number.isNaN(end.getTime())) return "until you take it back";
  if (end.toDateString() === now.toDateString()) return "until today";
  if (end.toDateString() === new Date(now.getTime() + DAY).toDateString()) return "until tomorrow";
  return `until ${dayName(end)}`;
}

/** The choices of the Invitation's Until, with the day each one ends on. */
export function untilOptions(now = new Date()): { value: 1 | 7 | 30; label: string }[] {
  const on = (days: number) => `${dayName(new Date(now.getTime() + days * DAY))}, in ${days} days`;
  return [
    { value: 1, label: "Tomorrow" },
    { value: 7, label: on(7) },
    { value: 30, label: on(30) },
  ];
}

/** Which of Until's choices an invitation's last moment is (the nearest), or null: until it is taken back. */
export function daysOf(until: string | null, now = new Date()): InvitationDays {
  if (until === null) return null;
  const left = (Date.parse(until) - now.getTime()) / DAY;
  return left < 4 ? 1 : left < 18 ? 7 : 30;
}

/** The line under an invitation: "until 1 January · may edit · 2 joined". */
export function invitationLine(i: HubInvitation, now = new Date()): string {
  const may = i.may === "run" ? "may edit and run code" : "may edit";
  return `${untilText(i.until, now)} · ${may}${i.many && i.used ? ` · ${i.used} joined` : ""}`;
}

/** The invitations to list: not one for one person that was used, nor one still `held` by its open window. */
export const listedInvitations = (data: HubPeopleData, held: ReadonlySet<string> = new Set()) =>
  data.invitations.filter((i) => (i.many || !i.used) && !held.has(i.id));

/** Who is in `data` and wasn't among `before` (ids): never the viewer, nor anybody without a name. */
export const newPeople = (before: ReadonlySet<string>, data: HubPeopleData) =>
  data.people.filter((p) => p.name && p.id !== data.me && !before.has(p.id));

/** How many people a hub has: "1 person", "3 people". */
export const peopleCount = (n: number) => (n === 1 ? "1 person" : `${n} people`);
