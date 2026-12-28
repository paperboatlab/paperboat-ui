// What a browser keeps from a page over plain http at an address that isn't this computer's, as a hub on a home network
// would be served: `crypto.randomUUID`, `crypto.subtle`, the clipboard and the capture of the tab are there over https
// and on localhost only. Here is what a page does without them.

/** The lower-case hex SHA-256 of these bytes, worked out in the page: what `crypto.subtle.digest` would give. */
export { sha256Hex } from "./pbr/sha256.ts";

/** A random id in the form of `crypto.randomUUID`, made with `getRandomValues`, which every page has. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Why `what` is off where only the browser can do it and it won't. */
export const needsHttps = (what: string) =>
  `${what} doesn't work at this address: a browser allows it only over https or on localhost`;

/** Puts `text` on the clipboard and says whether it got there. Call it from the press itself: where the page has no
 *  `navigator.clipboard`, the older way copies what is selected, which counts only while the press does. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const from = document.activeElement as HTMLElement | null;
    const box = document.createElement("textarea");
    box.value = text;
    box.readOnly = true;
    box.style.position = "fixed";
    box.style.opacity = "0";
    // inside the dialog it is asked from, which keeps the focus to itself
    (from?.closest(".dialog") ?? document.body).append(box);
    box.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {}
    box.remove();
    from?.focus();
    return copied;
  }
}
