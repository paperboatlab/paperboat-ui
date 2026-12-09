// A web page in the folder or hub (an .html file): the apps show its source, not the page, so they offer to open it in
// the user's browser, served by the app's own server at `/page/<path>` (app-server.js `servePage`), where its relative
// links, pictures and scripts load beside it; a file:// path is one the browser may refuse. The offer is a bar above
// the source (WebPageBar) and Open in browser in the file's menu (webPageItem), the same in every app.
import type { MenuEntry } from "../menus/Menu.tsx";

/** Where the app's server serves its files to the browser (app-server.js PAGE_ROUTE). */
export const PAGE_ROUTE = "/page/";

/** Whether `path` is a web page the browser shows (.html, .htm). */
export const isWebPage = (path: string) => /\.html?$/i.test(path);

/** The URL the app's server gives the browser for `path` (relative to the folder or hub). */
export const pageUrl = (path: string, origin = typeof location === "undefined" ? "" : location.origin) =>
  origin + PAGE_ROUTE + path.split("/").map(encodeURIComponent).join("/");

/** `path` in the user's browser: a Paperboat window sends a new window's link to the system browser, a browser tab
 *  opens it in a new tab. */
export const openInBrowser = (path: string) => void window.open(pageUrl(path), "_blank", "noreferrer");

/** Open in browser, for the file menu's Open group (a web page only, else null). */
export const webPageItem = (path: string, open: (path: string) => void = openInBrowser): MenuEntry | null =>
  isWebPage(path) ? { id: "browser", label: "Open in browser", icon: "link-external", run: () => open(path) } : null;
