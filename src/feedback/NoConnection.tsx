// A page that lost its server, and can still be typed in: Malachite's and Articula's line at the window's foot, with its
// wait. A server that starts again takes a moment, so a loss is said only once it lasts.
import { useEffect, useState } from "react";
import { Key } from "../controls/Key.tsx";
import { Banner } from "./Banner.tsx";

const SAY_MS = 700;

/** "No connection · You can keep typing", with **Try now**: said once the server has been out of reach for a moment. */
export function NoConnection({ up, onTry }: { up: boolean; onTry: () => void }) {
  const [lasted, setLasted] = useState(false);
  useEffect(() => {
    setLasted(false);
    if (up) return;
    const timer = setTimeout(() => setLasted(true), SAY_MS);
    return () => clearTimeout(timer);
  }, [up]);
  if (up || !lasted) return null;
  return (
    <Banner
      float
      keys={
        <Key size="sm" onClick={onTry}>
          Try now
        </Key>
      }
    >
      No connection · You can keep typing
    </Banner>
  );
}
