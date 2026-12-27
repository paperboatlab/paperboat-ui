// The one place the kit asks a shared hub about its people and invitations: `hubPeople(base)`, the requests under
// `<base>auth/` of the Paperboat that shares the hub. A page of the hub asks with `base` "/h/<id>/" (or "../"); the
// Launcher asks with the hub's whole address and a fetch of its own, which signs the request.
import { hubGoneWords } from "./goneWords.js";
import type { Access, HubInvitation, HubPeopleData, HubPerson, InvitationAsk } from "./peopleModel.ts";

function refusal(status: number, data: { state?: string; error?: string; gone?: { by: string } }) {
  if (data.gone) return hubGoneWords(data.gone.by)[0];
  if (data.error === "unwritten") return "The hub couldn't save the change, so nothing changed.";
  if (data.error === "full") return "This hub has 100 open invitations. Take one back first.";
  if (data.state === "full") return "This hub is full.";
  if (status === 0) return "Can't reach the hub.";
  if (status === 403) return "Only the host can do that.";
  return `The hub refused this (${status}).`;
}

/** A request the hub refused, or that never got to it (`status` 0). `gone`: the host took this person out. */
export class HubRefusal extends Error {
  readonly status: number;
  readonly gone?: { by: string };
  constructor(status: number, data: { state?: string; error?: string; gone?: { by: string } } = {}) {
    super(refusal(status, data));
    this.name = "HubRefusal";
    this.status = status;
    this.gone = data.gone;
  }
}

export type HubPeopleClient = {
  list: () => Promise<HubPeopleData>;
  /** Makes an invitation: valid at once. */
  invite: (ask: InvitationAsk) => Promise<HubInvitation>;
  change: (invitation: string, ask: Partial<InvitationAsk>) => Promise<HubInvitation>;
  /** Its link stops working. One that is gone already is no failure. */
  takeBack: (invitation: string) => Promise<void>;
  setMay: (person: string, may: Access) => Promise<void>;
  /** Takes a person out of the hub. Answers the invitation they came with, when it is one for several people that
   *  still lets people in. One who is gone already is no failure. */
  remove: (person: string) => Promise<HubInvitation | undefined>;
  /** Ends this browser's own session. */
  leave: () => Promise<void>;
};

/** The host's own window before anybody used a host link is listed with its id and role only. */
const whole = (p: Partial<HubPerson> & Pick<HubPerson, "id" | "role">): HubPerson => ({
  name: "",
  color: 1,
  may: "run",
  here: p.role === "host" && !p.name ? [{ app: "paperboat", file: null }] : [],
  ...p,
});

export function hubPeople(base: string, fetcher: typeof fetch = fetch): HubPeopleClient {
  const auth = `${base.replace(/\/*$/, "/")}auth/`;
  const ask = async (method: string, path: string, body?: object, gone = false) => {
    let r: Response;
    try {
      r = await fetcher(`${auth}${path}`, {
        method,
        // said also without a body: the hub takes a change from no other type
        headers: method === "GET" ? undefined : { "content-type": "application/json" },
        body: body && JSON.stringify(body),
        cache: "no-store",
        redirect: "error",
        // a window that closes with its page still takes its link back
        keepalive: method === "DELETE",
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new HubRefusal(0);
    }
    if (r.status === 404 && gone) return undefined;
    const data = r.status === 204 ? undefined : await r.json().catch(() => undefined);
    if (!r.ok) throw new HubRefusal(r.status, data ?? {});
    return data;
  };
  const one = (kind: "invitations" | "people", id: string) => `${kind}/${encodeURIComponent(id)}`;
  return {
    async list() {
      const data = await ask("GET", "people");
      if (!Array.isArray(data?.people) || typeof data.me !== "string") throw new HubRefusal(502);
      return { me: data.me, people: data.people.map(whole), invitations: data.invitations ?? [] };
    },
    invite: (a) => ask("POST", "invitations", a),
    change: (id, a) => ask("PATCH", one("invitations", id), a),
    takeBack: (id) => ask("DELETE", one("invitations", id), undefined, true),
    setMay: async (id, may) => void (await ask("PATCH", one("people", id), { may })),
    remove: async (id) => (await ask("DELETE", one("people", id), undefined, true))?.invitation,
    leave: () => ask("POST", "leave"),
  };
}
