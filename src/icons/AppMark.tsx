// An app's mark (its tile). `idle` makes it the top-left icon at rest: still for at least 10 s, then
// now and then it folds to the parcel and unfolds once. It pauses while the window is hidden or not
// focused (and while `paused`, e.g. under the splash), stops at once on hover or click (finishing the
// unfold, never cut mid-fold), and reduced motion keeps the rest pose. `loop` (About) folds on and on,
// a second on the finished logo between folds. A click folds it back to the parcel and unfolds it once, as
// the site's icons do; a click while it plays does nothing.
// An app the kit has no mark for (P9, paperboat#261) shows its own `icon` (from its app.toml, kept with the install) at
// the mark's size and corner, still: it has no fold. With none, or one that doesn't load, it shows the Apps icon.
// The page holds a copy of the frames and draws from it, so a fold asks the server nothing once it has them: the server
// may be gone (malachite#355), or a guest's sign-in over (paperboat-ui#972). A frame that can't be had is never drawn as
// a broken picture: the fold stops, and the last good frame stays.
import { useEffect, useRef, useState } from "react";
import { APPS, FOLD_MS, FRAMES, frameAt, restMs, type App } from "./fold.ts";
import { Icon } from "./Icon.tsx";

/** Whether the kit has a mark (and a fold) for this app. */
export const hasMark = (app: string): app is App => (APPS as readonly string[]).includes(app);

let markBaseSet: string | null = null;

/** Says where `marks/<app>/` is when it isn't beside the page: a script that draws on another site's page (Malachite
 *  reader's `<malachite-reader>` element, an exported site's pages in their folders) ships the marks beside itself. A
 *  URL ending in `/`; null goes back to the page's. */
export function setMarkBase(url: string | null) {
  markBaseSet = url;
}

/** Where the marks are: beside the page, as every app copies `marks/<app>/` next to its index.html (as its icon
 *  link does), unless `setMarkBase` says otherwise. Not beside this module: an app's bundle splits the kit into
 *  `chunks/`, where `import.meta.url` points (Simplicial QA B5, Julix J1). Outside a page (tests, about:blank) the
 *  kit's own `src/marks/`. */
export const markBase = () => {
  if (markBaseSet) return markBaseSet;
  const page = typeof document !== "undefined" ? document.baseURI : "";
  return page && !page.startsWith("about:") ? page : import.meta.url;
};

/** A frame of the app's fold (1 the parcel … FRAMES), past the last the rest pose. */
export const markUrl = (app: App, frame: number) =>
  new URL(
    frame > FRAMES[app] ? `marks/${app}/rest.webp` : `marks/${app}/${String(frame).padStart(2, "0")}.webp`,
    markBase(),
  ).href;

/** The frames this page holds, each as a `data:` URL, by where it came from: the share gateway answers a guest with
 *  `no-store`, so the browser may ask for a frame it showed before, and a guest whose sign-in is over gets a 401. */
const copies = new Map<string, string>();
const asked = new Set<string>();

/** Fetches the frame at `url` once, to hold a copy. False where the page can't have one (a page opened from a file,
 *  marks on another origin): the frame is drawn from its URL there, as any picture. */
export function holdFrame(url: string): boolean {
  const ours = /^https?:/.test(url) && typeof origin === "string" && url.startsWith(`${origin}/`);
  if (!ours || typeof fetch !== "function") return false;
  if (!asked.has(url)) {
    asked.add(url);
    fetch(url)
      .then(async (r) => {
        const frame = r.ok ? await r.blob() : null;
        if (!frame?.type.startsWith("image/")) return void asked.delete(url);
        const reader = new FileReader();
        reader.onload = () => copies.set(url, reader.result as string);
        reader.readAsDataURL(frame);
      })
      .catch(() => asked.delete(url));
  }
  return true;
}

/** What to draw the frame at `url` from: the copy, once the page holds one. */
export const frameSrc = (url: string) => copies.get(url) ?? url;

export function AppMark({
  app,
  icon,
  size = 24,
  label,
  ...motion
}: {
  /** The app's name: one the kit has a mark for, or any other. */
  app: string;
  /** The app's own icon (a URL), for an app the kit has no mark for. */
  icon?: string;
  size?: number;
  idle?: boolean;
  loop?: boolean;
  paused?: boolean;
  label?: string;
}) {
  if (app === "paperboat") {
    return size <= 24 ? (
      <StillIcon name="mark-paperboat" size={size} label={label} />
    ) : (
      <img
        className="app-mark paperboat-mark"
        src={new URL("marks/paperboat/mark.svg", markBase()).href}
        width={size}
        height={size}
        alt={label ?? ""}
        draggable={false}
      />
    );
  }
  if (hasMark(app)) return <FoldedMark app={app} size={size} label={label} {...motion} />;
  return <ThirdPartyMark icon={icon} size={size} label={label} />;
}

function StillIcon({ name, size, label }: { name: "mark-paperboat" | "a-apps"; size: number; label?: string }) {
  return (
    <span className="app-mark still" style={{ width: size, height: size }}>
      <Icon name={name} label={label} />
    </span>
  );
}

function ThirdPartyMark({ icon, size, label }: { icon?: string; size: number; label?: string }) {
  const [failed, setFailed] = useState<string | null>(null); // the icon that didn't load
  if (!icon || failed === icon) return <StillIcon name="a-apps" size={size} label={label} />;
  return (
    <img
      className="app-mark own"
      src={icon}
      width={size}
      height={size}
      alt={label ?? ""}
      draggable={false}
      onError={() => setFailed(icon)}
    />
  );
}

function FoldedMark({
  app,
  size,
  idle = false,
  loop = false,
  paused = false,
  label,
}: {
  app: App;
  size: number;
  idle?: boolean;
  loop?: boolean;
  paused?: boolean;
  label?: string;
}) {
  const [frame, setFrame] = useState(FRAMES[app] + 1);
  const still = useRef(false); // hover or click: no new fold; a fold under way turns back at once
  const busy = useRef(false); // a fold is playing (idle's or a click's)
  const clickRaf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(clickRaf.current), []);
  const good = useRef<string | null>(null); // the last frame that loaded
  const [lost, setLost] = useState(false); // a frame failed to load: no more folds, the last good frame stays
  useEffect(() => {
    good.current = null;
    setLost(false);
  }, [app]);
  const fold = () => {
    if (busy.current || lost || matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    busy.current = true;
    const t0 = performance.now(),
      end = 2 * FOLD_MS[app];
    const step = (now: number) => {
      setFrame(frameAt(app, now - t0));
      if (now - t0 < end) clickRaf.current = requestAnimationFrame(step);
      else busy.current = false;
    };
    clickRaf.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    if (lost || !(idle || loop) || typeof window === "undefined") return;
    if (matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    for (let f = 1; f <= FRAMES[app] + 1; f++) {
      const url = markUrl(app, f); // ready before the first fold
      if (!holdFrame(url)) new Image().src = url;
    }
    const rest = () => (loop ? 1000 : restMs());
    let timer = 0,
      raf = 0,
      rested = 0,
      last = performance.now(),
      wait = rest();
    const awake = () => !document.hidden && (loop || document.hasFocus()) && !paused && !still.current;
    const tick = () => {
      // count rest only while awake
      const now = performance.now();
      if (awake()) rested += now - last;
      last = now;
      if (rested >= wait && !busy.current) return play();
      timer = window.setTimeout(tick, 250);
    };
    const play = () => {
      const one = FOLD_MS[app];
      busy.current = true;
      let t0 = performance.now();
      const step = (now: number) => {
        let t = now - t0;
        if (still.current && t < one) {
          t = 2 * one - t;
          t0 = now - t;
        } // folding: turn back, unfold from here
        setFrame(frameAt(app, t));
        if (t < 2 * one) raf = requestAnimationFrame(step);
        else {
          busy.current = false;
          rested = 0;
          wait = rest();
          last = performance.now();
          tick();
        }
      };
      raf = requestAnimationFrame(step);
    };
    tick();
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      busy.current = false;
      setFrame(FRAMES[app] + 1);
    };
  }, [app, lost, idle, loop, paused]);

  const url = markUrl(app, frame);
  return (
    <img
      className="app-mark"
      src={
        lost && good.current
          ? (copies.get(good.current) ?? copies.get(markUrl(app, FRAMES[app] + 1)) ?? good.current)
          : frameSrc(url)
      }
      onLoad={() => {
        if (lost) return;
        good.current = url;
        holdFrame(url);
      }}
      onError={() => {
        // keep the frame that was showing, and stop folding (there is nothing more to fetch)
        cancelAnimationFrame(clickRaf.current);
        busy.current = false;
        if (good.current) setLost(true);
      }}
      width={size}
      height={size}
      alt={label ?? ""}
      draggable={false}
      onPointerEnter={() => (still.current = true)}
      onPointerLeave={() => (still.current = false)}
      onPointerDown={() => (still.current = true)}
      onClick={fold}
    />
  );
}
