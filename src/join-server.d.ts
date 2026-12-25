// The types of join-server.js (`@paperboatlab/ui/join-server`): server code, Node only, in plain JavaScript.
/// <reference types="node" />

/** The page is at `/join`; it asks `POST /join/look` `{ code }`, takes the link with `POST /join` `{ code, name }`, and for
 *  Open in Paperboat asks `POST /join/ticket` `{ code, name }`: the app's link carries the ticket, never the code. */
export declare const JOIN_PATH: "/join";

export type JoinPageOptions = {
  /** A built app's folder, looked in first for `fonts/` and `marks/paperboat/` before the kit's own `src/`. */
  assetsDir?: string;
};

/** The page of a link, one for every code: the code stands after the `#`, so no server sees it. */
export declare function renderJoinPage(options?: JoinPageOptions): string;

/** The headers that go with the page: a Content-Security-Policy that allows its one style and script by their hashes and
 *  requests to its own host only, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, no framing. */
export declare function joinHeaders(options?: JoinPageOptions): Record<string, string>;

/** Answers `GET /join` with the page. */
export declare function sendJoinPage(res: import("node:http").ServerResponse, options?: JoinPageOptions): void;
