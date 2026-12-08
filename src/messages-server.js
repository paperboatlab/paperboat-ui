// A message catalogue's lookups (catalogue.ts, docs/export.md), for the page and an app's server alike: plain
// JavaScript with no imports, so a Node server runs it as the page does (`@paperboatlab/ui/messages-server`; its types
// are messages-server.d.ts). The app declares its messages; how one is found and its words filled in is here, once.

/** The words with each `{name}` filled in; a value not given is left as `{name}`, so a miss shows; `null` is empty. */
export function fillMessage(text, params = {}) {
  return text.replace(/\{(\w+)\}/g, (all, k) => (k in params ? String(params[k] ?? "") : all));
}

/** An app's catalogue: `spec(id)`, its entry (none for an id it lacks), and `say(id, values)`, its words filled in
 *  with its id beside them, as a server sends a refusal (`{error, id}`) and the page shows one. */
export function catalogue(list) {
  const byId = new Map(list.map((m) => [m.id, m]));
  const spec = (id) => byId.get(id);
  const say = (id, params = {}) => {
    const m = byId.get(id);
    if (!m) throw new Error(`no message ${id} in the catalogue`);
    // a value given as null leaves out the detail it is in, as messageToast does (a move of several files: no "from")
    const detail = m.detail !== undefined && ![...m.detail.matchAll(/\{(\w+)\}/g)].some(([, k]) => params[k] === null);
    return { id, title: fillMessage(m.title, params), ...(detail ? { detail: fillMessage(m.detail, params) } : {}) };
  };
  return { spec, say };
}
