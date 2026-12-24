// The page of holdKeysBrowser.test.ts: an old note and a new one, both editable, and a hold that starts with the focus
// in the old one. Timers without a delay come a second late, as on a busy page, where what is typed overtakes them.
import { holdKeys } from "../src/menus/holdKeys.ts";

const timer = window.setTimeout.bind(window);
window.setTimeout = ((f: () => void, ms?: number) => timer(f, ms ?? 1000)) as typeof window.setTimeout;

const [old, made] = ["old note", ""].map((text) => {
  const e = document.createElement("div");
  e.contentEditable = "true";
  e.textContent = text;
  document.body.append(e);
  return e;
});
let release: ReturnType<typeof holdKeys>;
Object.assign(window, {
  start() {
    old.focus();
    release = holdKeys({ ms: 60_000 });
  },
  /** The new note is ready: what each holds then. */
  ready() {
    made.focus();
    release();
    return [old.textContent, made.textContent];
  },
});
