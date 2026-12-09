// The runtimes peek's data as an app asks paperboatd for it (paperboat-ui#160): asked when the peek opens and on
// news while it is open (`version`), never while it is closed; the last answer stays when a later ask fails, which
// says why. `act` runs a row's key (interrupt, restart) and asks again. RuntimesKey stays pure: this is the asking.
import { useCallback, useEffect, useRef, useState } from "react";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useRuntimesPeek<P>(ask: () => Promise<P>, version: unknown = 0) {
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState<P | null>(null);
  const [error, setError] = useState("");
  const askRef = useRef(ask);
  askRef.current = ask;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    let live = true;
    askRef.current().then(
      (p) => {
        if (live) {
          setPeek(p);
          setError("");
        }
      },
      (e) => {
        if (live) setError(message(e));
      },
    );
    return () => {
      live = false;
    };
  }, [open, version]);
  const act = useCallback((f: () => Promise<unknown>) => {
    // a key's answer may come after the key is gone (a restart): then nothing is set
    void f()
      .catch((e) => {
        if (mounted.current) setError(message(e));
      })
      .then(() =>
        askRef.current().then(
          (p) => {
            if (mounted.current) setPeek(p);
          },
          () => {},
        ),
      );
  }, []);
  /** For RuntimesKey's `onOpenChange`. */
  const onOpenChange = useCallback((o: boolean) => setOpen(o), []);
  return { peek, error, open, act, onOpenChange };
}
