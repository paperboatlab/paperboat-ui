// The lightbox (malachite#442): a click on a picture in a page the app drew from HTML (Malachite reader's notes, the
// export, F1's docs) fills the window with it, a click or Esc closes it. A video plays on a click, so it has an expand
// key in its corner instead: put `<button class="pb-expand" aria-label="Expand">` inside an element with
// `data-pb-media` that holds the `<video>` (`expandKey` is that markup), and the key opens it in the lightbox, still
// playing from where it was. Focus stays inside while it is open and goes back to the picture (or the key) on close; the
// words under it are the picture's caption, title or alt text. No network: the page's own picture, the kit's icons.
//
// `useLightbox(root)` listens on the page's element and returns what to render beside it (the open lightbox, in the
// page's own root, so a shadow root's styles reach it). A picture marked `data-no-zoom`, one inside a link or a button, and
// an icon are left alone.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../icons/Icon.tsx";
import { tabTarget, tabbables } from "../dialogs/modal.ts";
import { captionOf, fitSize, zoomable, type LightboxItem } from "./lightboxModel.ts";

/** The expand key's markup, for a renderer that draws a video: inside an element that has `data-pb-media`. */
export const expandKey = (label = "Expand") =>
  `<button type="button" class="pb-expand" aria-label="${label}" title="${label}"><svg class="pb-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.2" d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg></button>`;

/** The room under a picture for its words, and the key above them. */
const CAPTION = 48;

type Opened = { item: LightboxItem; opener: HTMLElement; video?: HTMLVideoElement };

/** The page's picture as the lightbox shows it, or null when it doesn't open. */
function imageOf(img: HTMLImageElement): LightboxItem | null {
  if (
    !zoomable({
      inControl: !!img.closest("a[href], button, summary"),
      optOut: img.closest("[data-no-zoom]") !== null,
      icon: img.classList.contains("pb-icon"),
      naturalWidth: img.naturalWidth,
      width: img.getBoundingClientRect().width,
    })
  )
    return null;
  const src = img.currentSrc || img.src;
  if (!src) return null;
  return {
    kind: "image",
    src,
    caption: captionOf(img.closest("figure")?.querySelector("figcaption")?.textContent, img.title, img.alt),
  };
}

/** The video an expand key belongs to, as the lightbox shows it. */
function videoOf(key: Element): { item: LightboxItem; video: HTMLVideoElement } | null {
  const video = key.closest("[data-pb-media]")?.querySelector("video");
  if (!video) return null;
  const src = video.currentSrc || video.src;
  if (!src) return null;
  const caption = captionOf(
    video.closest("figure")?.querySelector("figcaption")?.textContent,
    video.title,
    video.getAttribute("aria-label"),
  );
  return {
    video,
    item: {
      kind: "video",
      src,
      caption,
      poster: video.poster || undefined,
      time: video.currentTime,
      playing: !video.paused,
    },
  };
}

/** Listens on `el` for a click on a picture or an expand key, marks the pictures that open, and says what it opened. */
function listen(el: HTMLElement, setOpened: (o: Opened) => void): () => void {
  const open = (target: EventTarget | null, opener: HTMLElement | null): boolean => {
    const t = target instanceof Element ? target : null;
    const key = t?.closest(".pb-expand");
    if (key) {
      const v = videoOf(key);
      if (!v) return false;
      v.video.pause();
      setOpened({ item: v.item, opener: key as HTMLElement, video: v.video });
      return true;
    }
    const img = t?.closest("img");
    const item = img && imageOf(img);
    if (!img || !item) return false;
    setOpened({ item, opener: opener ?? img });
    return true;
  };
  const click = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (open(e.target, null)) e.preventDefault();
  };
  const key = (e: KeyboardEvent) => {
    if ((e.key !== "Enter" && e.key !== " ") || e.defaultPrevented || e.target instanceof HTMLButtonElement) return;
    if (e.target instanceof HTMLImageElement && e.target.hasAttribute("data-pb-zoom") && open(e.target, e.target))
      e.preventDefault();
  };
  // a picture that opens is shown so (the zoom-in cursor) and can be reached by keyboard
  const mark = () => {
    for (const img of el.querySelectorAll("img")) {
      const on = imageOf(img) !== null;
      if (on === img.hasAttribute("data-pb-zoom")) continue;
      if (on) {
        img.setAttribute("data-pb-zoom", "");
        if (!img.hasAttribute("tabindex")) img.setAttribute("tabindex", "0");
      } else {
        img.removeAttribute("data-pb-zoom");
        if (img.getAttribute("tabindex") === "0") img.removeAttribute("tabindex");
      }
    }
  };
  mark();
  const seen = new MutationObserver(mark);
  seen.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "srcset", "class"] });
  el.addEventListener("load", mark, true);
  el.addEventListener("click", click);
  el.addEventListener("keydown", key);
  return () => {
    seen.disconnect();
    el.removeEventListener("load", mark, true);
    el.removeEventListener("click", click);
    el.removeEventListener("keydown", key);
  };
}

/** Listens on `root` for a click on a picture or an expand key, and returns the open lightbox to render. The element may
 *  come after the first render (the page is still loading): it is listened to when it is there. */
export function useLightbox(root: RefObject<HTMLElement | null>): ReactNode {
  const [opened, setOpened] = useState<Opened | null>(null);

  // the page's element may come after the first render (a page that is still loading): it is looked at after every
  // render, and listened to as soon as it is there, and again if it is another element
  const attached = useRef<{ el: HTMLElement; off: () => void } | null>(null);
  useEffect(() => {
    const el = root.current;
    if (attached.current?.el === el) return;
    attached.current?.off();
    attached.current = el ? { el, off: listen(el, setOpened) } : null;
  });
  useEffect(
    () => () => {
      attached.current?.off();
      attached.current = null;
    },
    [],
  );

  const close = useCallback(
    (at?: { time: number; playing: boolean }) => {
      if (!opened) return;
      const { video, opener } = opened;
      setOpened(null);
      if (video && at) {
        video.currentTime = at.time;
        if (at.playing) void video.play().catch(() => {});
      }
      if (opener.isConnected) opener.focus({ preventScroll: true });
    },
    [opened],
  );

  if (!opened) return null;
  const host = root.current?.getRootNode();
  const into = host instanceof ShadowRoot ? host : document.body;
  return createPortal(<Lightbox item={opened.item} onClose={close} />, into as unknown as Element);
}

/** The open lightbox: the picture or video as large as the window holds, its words under it. Esc, a click outside the
 *  video or the key close it; Tab stays inside. */
export function Lightbox({
  item,
  onClose,
}: {
  item: LightboxItem;
  onClose: (at?: { time: number; playing: boolean }) => void;
}) {
  const box = useRef<HTMLDivElement>(null),
    closeKey = useRef<HTMLButtonElement>(null),
    video = useRef<HTMLVideoElement>(null);
  // a picture as large as the window holds (the words under it take their room), up to three times its own size
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const fit = (img: HTMLImageElement) =>
    setSize(
      fitSize(
        { width: img.naturalWidth, height: img.naturalHeight },
        { width: innerWidth, height: innerHeight - CAPTION },
      ),
    );
  const done = useCallback(() => {
    const v = video.current;
    onClose(v ? { time: v.currentTime, playing: !v.paused } : undefined);
  }, [onClose]);
  const latest = useRef(done);
  latest.current = done;

  useLayoutEffect(() => closeKey.current?.focus({ preventScroll: true }), []);
  // The larger video takes over from the page's at once, before its metadata is there: the time is kept as where it
  // starts, and `play()` ends its pause now. So closing at any moment hands back where it was, and playing only if it
  // was (paperboat-ui#438). Once, as it opens: a new `item` object for the same video must not put it back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useLayoutEffect(() => {
    const v = video.current;
    if (!v || item.kind !== "video") return;
    v.currentTime = item.time;
    if (item.playing) void v.play().catch(() => {});
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        latest.current();
      } else if (e.key === "Tab" && box.current) {
        const root = box.current.getRootNode() as Document | ShadowRoot;
        const to = tabTarget(tabbables(box.current), root.activeElement, e.shiftKey);
        if (to) {
          e.preventDefault();
          to.focus();
        }
      }
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, []);

  return (
    <div
      ref={box}
      className="pb-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={item.caption || (item.kind === "video" ? "Video" : "Picture")}
      onClick={(e) => {
        // a click on a picture or outside closes it; on a video, only outside (the video's own click plays it)
        if (item.kind === "image" || !(e.target instanceof Element && e.target.closest("video, figcaption"))) done();
      }}
    >
      <figure className="pb-lightbox-fig">
        {item.kind === "image" ? (
          <img
            className="pb-lightbox-media"
            src={item.src}
            alt={item.caption}
            style={size ?? undefined}
            onLoad={(e) => fit(e.currentTarget)}
          />
        ) : (
          // biome-ignore lint/a11y/useMediaCaption: it is the page's own video, shown larger; its tracks are not the lightbox's to add
          <video
            ref={video}
            className="pb-lightbox-media"
            src={item.src}
            poster={item.poster}
            controls
            aria-label={item.caption || undefined}
          />
        )}
        {item.caption && <figcaption className="pb-lightbox-caption">{item.caption}</figcaption>}
      </figure>
      <button ref={closeKey} type="button" className="pb-lightbox-close" aria-label="Close" onClick={done}>
        <Icon name="remove" />
      </button>
    </div>
  );
}
