// The engine's toasts in a page: a hook over createEngineNotices (engineNotices.ts). An app passes its toasts, where its
// server's events come from, and what it takes to make the machine; the words and the rules are the kit's.
import { useEffect, useMemo, useRef } from "react";
import type { Listen } from "../workspace/server.ts";
import { createEngineNotices, engineEventOf, type EngineEvent, type EngineNoticeOptions } from "./engineNotices.ts";

/** Says the engine's states as toasts for as long as the page is open. `listen` is the app's event stream
 *  (`eventStream("/events")`); `show` and `dismiss` are the page's toasts'. Returns `said`: whether a start's failure is
 *  already on one of them. */
export function useEngineNotices(
  listen: Listen,
  options: EngineNoticeOptions,
  /** Whether a server's message is paperboatd's event; the default takes `{type: "runtime", event}`. */
  pick: (msg: unknown) => EngineEvent | undefined = engineEventOf,
) {
  const latest = useRef(options);
  latest.current = options;
  // made once, not in the effect: a machine being made is this instance's state, and the toast's key belongs to it
  const notices = useMemo(
    () =>
      createEngineNotices({
        show: (t) => latest.current.show(t),
        dismiss: (id) => latest.current.dismiss(id),
        get app() {
          return latest.current.app;
        },
        get makeMachine() {
          return latest.current.makeMachine;
        },
        get mac() {
          return latest.current.mac;
        },
        get progressMs() {
          return latest.current.progressMs;
        },
        get retry() {
          return latest.current.retry;
        },
      }),
    [],
  );
  useEffect(
    () =>
      listen((msg) => {
        const e = pick(msg);
        if (e) notices.handle(e);
      }),
    [listen, pick, notices],
  );
  return useMemo(() => ({ said: notices.said }), [notices]);
}
