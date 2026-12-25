// An app's tile as a small still picture, from the kit's own data (`MARK_DATA`: it needs no marks/ beside the page):
// Switch app…'s rows and the Open in key. An app the kit has no mark for takes its server's (`url`), else a file glyph.
import { markAt } from "../workspace/morph.ts";
import { Icon } from "./Icon.tsx";
import { MARK_DATA } from "./marks.ts";

/** Whether the kit has this app's tile. */
export const hasTile = (app: string): boolean => Object.hasOwn(MARK_DATA, app);

export function TileMark({ app, url }: { app?: string; url?: string }) {
  const src = app ? (MARK_DATA[app] ?? (url ? markAt(url, app) : null)) : null;
  return src ? <img className="switch-mark" src={src} alt="" draggable={false} /> : <Icon name="file" />;
}
