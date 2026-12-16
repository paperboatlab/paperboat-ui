// The reader's lightbox (malachite#442) on a page drawn from HTML, as Malachite reader draws a note: `npm run demo`, then
// open demo/lightbox.html (?theme=dark; ?late draws the page after a moment). A click on the picture fills the window with it, a click or Esc closes it; the
// picture in a link, the icon and the little badge stay as they are; the light and dark pair shows the one for the theme;
// the clip has an expand key in its corner. lightboxBrowser.test.ts opens this page too.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { expandKey, useLightbox } from "../src/reader/index.ts";

// what the page threw, for the test
const errors: string[] = [];
(window as unknown as { __errors: string[] }).__errors = errors;
window.addEventListener("error", (e) => errors.push(e.message));
window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));

const q = new URLSearchParams(location.search);
document.documentElement.setAttribute("data-theme", q.get("theme") === "dark" ? "dark" : "light");

/** A drawing for a picture: a window with a title bar in `bg`, so each one can be told apart. */
const picture = (bg: string, title: string, w = 320, h = 200) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${bg}"/><rect width="${w}" height="24" fill="#333"/><text x="12" y="17" fill="#fff" font-family="sans-serif" font-size="13">${title}</text><circle cx="${w / 2}" cy="${h / 2 + 12}" r="${h / 4}" fill="#fff" fill-opacity=".6"/></svg>`,
  )}`;

const HTML = `
<h1>Screenshots</h1>
<p>The rig running: <img id="shot" alt="The rig running" src="${picture("#7aa2c8", "Rig")}"></p>
<p><a href="#elsewhere"><img id="linked" alt="A linked picture" src="${picture("#c8a27a", "Linked")}"></a></p>
<p>An icon <img id="icon" class="pb-icon" alt="" src="${picture("#999", "i", 16, 16)}"> and a badge <img id="badge" alt="badge" src="${picture("#999", "b", 20, 20)}"> stay.</p>
<p><img class="pair-light" id="light" alt="Wiring, light" src="${picture("#e8e8e0", "Light")}"><img class="pair-dark" id="dark" alt="Wiring, dark" src="${picture("#2a2a2a", "Dark")}"></p>
<figure id="clip" data-pb-media><video id="vid" muted loop playsinline aria-label="A short clip"></video>${expandKey()}<figcaption>A short clip</figcaption></figure>
<p><img id="nozoom" data-no-zoom alt="Not for zoom" src="${picture("#a2c87a", "Nope")}"></p>
`;

/** A one second clip drawn on a canvas and recorded (a page on file:// has no video file of its own): its blob URL. */
async function clip(): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: "video/webm" });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise<void>((r) => {
    rec.onstop = () => r();
  });
  rec.start();
  const t0 = performance.now();
  await new Promise<void>((r) => {
    const draw = () => {
      const t = performance.now() - t0;
      g.fillStyle = `hsl(${(t / 4) % 360} 60% 55%)`;
      g.fillRect(0, 0, 320, 180);
      g.fillStyle = "#fff";
      g.fillRect(20 + ((t / 10) % 240), 70, 40, 40);
      if (t < 2500) requestAnimationFrame(draw);
      else r();
    };
    draw();
  });
  rec.stop();
  await done;
  return URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
}

function Page() {
  const root = useRef<HTMLDivElement>(null);
  const lightbox = useLightbox(root);
  const [ready, setReady] = useState(false);
  // ?late: the page is not there at the first render, as a reader's page that is still loading (the hook follows it)
  const [shown, setShown] = useState(!q.has("late"));
  useEffect(() => {
    if (!shown) setTimeout(() => setShown(true), 400);
  }, [shown]);
  useEffect(() => {
    void clip().then((src) => {
      const v = root.current?.querySelector("video");
      if (!v) return;
      v.src = src;
      v.addEventListener("loadeddata", () => setReady(true), { once: true });
    });
  }, []);
  return (
    <>
      <style>{`
        .doc { max-width: 560px; margin: 0 auto; padding: 24px; font: var(--size-md)/1.5 var(--font-sans); color: var(--text); }
        .doc img { vertical-align: middle; }
        .doc #shot, .doc #linked, .doc #light, .doc #dark, .doc #nozoom { width: 240px; height: auto; border-radius: var(--radius-md); }
        .doc #icon { width: 16px; height: 16px; } .doc #badge { width: 20px; height: 20px; }
        .pair-dark { display: none; }
        :root[data-theme="dark"] .pair-light { display: none; } :root[data-theme="dark"] .pair-dark { display: inline; }
        .doc video { width: 320px; display: block; }
        .doc figure { margin: 0 0 12px; width: 320px; }
      `}</style>
      {shown && <div ref={root} className="doc" data-ready={ready} dangerouslySetInnerHTML={{ __html: HTML }} />}
      {lightbox}
    </>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<Page />);
