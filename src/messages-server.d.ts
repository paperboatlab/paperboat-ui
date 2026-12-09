// The types of messages-server.js (`@paperboatlab/ui/messages-server`): the page and an app's server alike.
import type { MessageParams, MessageSpec } from "./feedback/catalogue.ts";

/** A message said: its id and its words, filled in. */
export type Said<Id extends string = string> = { id: Id; title: string; detail?: string };

/** The words with each `{name}` filled in; a value not given is left as `{name}`, so a miss shows; `null` is empty. */
export function fillMessage(text: string, params?: MessageParams): string;

export type Catalogue<Id extends string> = {
  /** The entry of an id: the catalogue's own always has one; any other string may not. */
  spec: { (id: Id): MessageSpec; (id: string): MessageSpec | undefined };
  /** A message by its id, its words filled in (an id the catalogue lacks throws: a bug the app's tests catch). */
  say: (id: Id, params?: MessageParams) => Said<Id>;
};

/** An app's catalogue: its lookups (`spec`, `say`), from the list it declares. */
export function catalogue<const M extends readonly MessageSpec[]>(list: M): Catalogue<M[number]["id"]>;
