// News that one of the kit's own parts has for the window, with no app code between: a setting that couldn't be saved
// (workspace/settings.ts). The window's `useToasts` shows it, the last one mounted; told before any is, it waits.
import type { ToastNews } from "./toastModel.ts";

/** A toast as the kit tells it: the same `id` again updates it. */
export type KitNews = ToastNews & { id: number };
type Show = (news: KitNews) => unknown;

const shows: Show[] = [];
let waiting: KitNews[] = [];

/** Says it in the window's toasts. */
export function tellWindow(news: KitNews) {
  const show = shows.at(-1);
  if (show) show(news);
  else waiting = [...waiting.filter((n) => n.id !== news.id), news];
}

/** Takes the kit's news with `show`, what waits first; returns the stop. */
export function onKitNews(show: Show) {
  shows.push(show);
  for (const n of waiting.splice(0)) show(n);
  return () => {
    const i = shows.lastIndexOf(show);
    if (i >= 0) shows.splice(i, 1);
  };
}
