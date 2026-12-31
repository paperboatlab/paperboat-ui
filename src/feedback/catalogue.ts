// A message catalogue: every toast, notice and error an app shows, once, with what it means and what to do. The app
// shows its words from here (so the text lives in one place) and the docs' Messages page is made from it
// (docs/export.md, `messages.json`). Pure data and functions: an app's server can use the same shape.
import { describe } from "../commands/keys.ts";
import { helpUrl } from "../help/helpModel.ts";
import { ENGINE_MESSAGES } from "./engineMessages.ts";
import type { ToastNews, ToastState } from "./toastModel.ts";

export type CatalogueLevel = "error" | "warning" | "info" | "done";

/** One message. `title` and `detail` are the words as shown, `{name}` where a value goes (`params` says what). */
export type MessageSpec = {
  /** Its help id: `<app>.msg.<name>`. */
  id: string;
  level: CatalogueLevel;
  /** `page`: the page shows it (a toast, a notice); `server`: the app's server sends it. */
  from: "page" | "server";
  title: string;
  detail?: string;
  params?: Record<string, string>;
  /** What it means, and what to do: plain sentences for the docs. */
  meaning: string;
  fix: string;
};

/** A message's values: a value not given is left as `{name}`, so a miss shows; `null` leaves out the detail it is in
 *  (a move of several files says no "from"). */
export type MessageParams = Record<string, string | number | null>;

export { fillMessage } from "../messages-server.js";
import { fillMessage } from "../messages-server.js";

const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

const STATE: Record<CatalogueLevel, ToastState | undefined> = {
  error: "failed",
  warning: "warning",
  info: undefined,
  done: "done",
};

/** A catalogue message as a toast: its words filled in, its state by its level, and Learn more on its page in the
 *  app's docs (`docs`: the app and the version its docs are at, "next" for a build that isn't a release; without
 *  it, the DocsScope's docs give Learn more by the toast's `msg`). */
export function messageToast(
  m: MessageSpec,
  params: MessageParams = {},
  docs?: { app: string; version: string },
): ToastNews {
  const state = STATE[m.level];
  const detail = m.detail !== undefined && !holes(m.detail).some((k) => params[k] === null);
  return {
    title: fillMessage(m.title, params),
    ...(detail ? { detail: fillMessage(m.detail!, params) } : {}),
    ...(state ? { state } : {}),
    ...(docs ? { help: helpUrl(docs.app, docs.version, m.id) } : {}),
    msg: m.id,
  };
}

/** The kit's own messages, shown the same in every app: failedToast and copiedToast, Files' undo history
 *  (files/history.ts), Make a package (packages/MakePackage.tsx), a folder's Boards (board/), the people of a hub on
 *  a server (hub/useHubPeople.ts) and the container engine's (engineMessages.ts). */
export const KIT_MESSAGES = [
  {
    id: "kit.msg.failed",
    level: "error",
    from: "page",
    title: "Couldn't do that",
    detail: "{error}",
    params: { error: "why, in the words of what failed" },
    meaning: "Something you asked for didn't happen; the words under the title say why.",
    fix: "Read the reason: it usually names what to change (a name that is taken, a folder that is gone). Then try again.",
  },
  {
    id: "kit.msg.copied",
    level: "done",
    from: "page",
    title: "{what} copied",
    detail: "{text}",
    params: { what: "the text", text: "the text, cut at 80 characters" },
    meaning: "The text is on the clipboard.",
    fix: "Nothing to do: paste it where you need it.",
  },
  {
    id: "kit.msg.setting-not-saved",
    level: "error",
    from: "page",
    title: "Couldn't save the setting",
    detail: "{error}",
    params: { error: "why, in the words of what failed" },
    meaning: "A setting you changed couldn't be written to settings.json, so it went back to what the file holds.",
    fix: "Read the reason: a folder that is read-only, or a disk that is full, is the usual one. Then change it again.",
  },
  {
    id: "kit.msg.settings-kept",
    level: "warning",
    from: "page",
    title: "Your settings file was damaged",
    detail: "kept as {file} · a new one starts from the defaults",
    params: { file: "where the damaged settings.json is now" },
    meaning:
      "settings.json, which every Paperboat app reads, wasn't readable (cut short, or edited by hand with a mistake). Paperboat moved it aside, unchanged, so nothing in it is lost.",
    fix: "Set what you had again, or repair the kept file and put it back as settings.json.",
  },

  // ── Files' undo history: what a step, its undo or its redo did ──
  {
    id: "kit.msg.step-done",
    level: "done",
    from: "page",
    title: "Done: {step}",
    params: { step: "the step, in the app's words" },
    meaning: "A step the app keeps in Files' history was redone.",
    fix: `Nothing to do; Undo on the toast or ${describe("Ctrl Z")} in Files takes it back.`,
  },
  {
    id: "kit.msg.step-undone",
    level: "done",
    from: "page",
    title: "Undone: {step}",
    params: { step: "the step, in the app's words" },
    meaning: "A step the app keeps in Files' history was undone.",
    fix: `Nothing to do; Redo on the toast or ${describe("Ctrl Shift Z")} in Files does it again.`,
  },
  {
    id: "kit.msg.trashed",
    level: "done",
    from: "page",
    title: "Moved {what} to the trash",
    detail: "from {where}",
    params: { what: "the file or folder", where: "the folder it was in (none for several)" },
    meaning: "The file or folder is in the trash, not deleted: it can come back.",
    fix: `Undo on the toast, ${describe("Ctrl Z")} in Files, or the trash in Files puts it back.`,
  },
  {
    id: "kit.msg.trashed-changed",
    level: "warning",
    from: "page",
    title: "Moved {what} to the trash",
    detail: "changed since {since} · in the trash",
    params: { what: "the file or folder", since: "the undo, the copy, or it was made" },
    meaning:
      "Undoing a new file or a duplicate, or redoing a move to the trash, met a file changed since: it went to the trash with the change, so nothing is lost.",
    fix: "Restore it from the trash in Files if you want the change back.",
  },
  {
    id: "kit.msg.trashed-undo",
    level: "done",
    from: "page",
    title: "Moved {what} to the trash",
    detail: "in the trash",
    params: { what: "the file or folder" },
    meaning: "Undoing a new file or a duplicate moved it to the trash, not away for good.",
    fix: `Redo on the toast or ${describe("Ctrl Shift Z")} in Files brings it back.`,
  },
  {
    id: "kit.msg.renamed",
    level: "done",
    from: "page",
    title: "Renamed {from} to {to}",
    params: { from: "the old name", to: "the new name" },
    meaning: "The file or folder has its new name.",
    fix: `Undo on the toast or ${describe("Ctrl Z")} in Files names it back.`,
  },
  {
    id: "kit.msg.moved",
    level: "done",
    from: "page",
    title: "Moved {what} to {where}",
    detail: "was {from}",
    params: {
      what: "the file or folder",
      where: "another folder",
      from: "where it was (none for several)",
    },
    meaning: "The file or folder is in its new folder.",
    fix: `Undo on the toast or ${describe("Ctrl Z")} in Files moves it back.`,
  },
  {
    id: "kit.msg.duplicated",
    level: "done",
    from: "page",
    title: "Duplicated {what}",
    detail: "as {name}",
    params: { what: "the file or folder", name: "the copy's name (none for several)" },
    meaning: "A copy is beside the original.",
    fix: `Undo on the toast or ${describe("Ctrl Z")} in Files moves the copy to the trash.`,
  },
  {
    id: "kit.msg.created",
    level: "done",
    from: "page",
    title: "Created {what}",
    detail: "in {where}",
    params: { what: "a new file", where: "the folder it is in (none for several)" },
    meaning: "The new file or folder is there.",
    fix: `Undo on the toast or ${describe("Ctrl Z")} in Files moves it to the trash.`,
  },
  {
    id: "kit.msg.adding",
    level: "info",
    from: "page",
    title: "Adding {what} to {where}",
    detail: "{progress}",
    params: {
      what: "a file or folder, or how many",
      where: "the folder they go into",
      progress: "how much has gone (none for empty folders)",
    },
    meaning: "Files dropped on the file tree are being copied into the folder. The originals stay where they are.",
    fix: "Stop on the toast ends it: what was already added stays, and what was half written goes.",
  },
  {
    id: "kit.msg.added",
    level: "done",
    from: "page",
    title: "{what} added to {where}",
    params: { what: "a file or folder, or how many", where: "the folder they are in" },
    meaning:
      "Copies of the dropped files are in the folder. A name that was there already is kept, and the new file got the next free one.",
    fix: `Undo on the toast or ${describe("Ctrl Z")} in Files moves them to the trash.`,
  },
  {
    id: "kit.msg.added-stopped",
    level: "done",
    from: "page",
    title: "{what} added to {where}",
    detail: "stopped: the rest was not added",
    params: { what: "a file or folder, or how many", where: "the folder they are in" },
    meaning:
      "The copy was stopped, by Stop or by opening another folder or hub. What had been added before stays; drop the others again to add them.",
    fix: `Undo on the toast or ${describe("Ctrl Z")} in Files moves what was added to the trash.`,
  },
  {
    id: "kit.msg.add-stopped",
    level: "info",
    from: "page",
    title: "Stopped adding {what}",
    detail: "nothing was added",
    params: { what: "a file or folder, or how many" },
    meaning:
      "The copy was stopped, by Stop or by opening another folder or hub, before the first file was whole. Nothing is left of it.",
    fix: "Drop the files again when you want them.",
  },
  {
    id: "kit.msg.not-added",
    level: "error",
    from: "page",
    title: "Couldn't add {what}",
    detail: "{why}",
    params: { what: "the file or folder, or how many", why: "why, as the app's server said" },
    meaning:
      "These didn't come: the disk is full, a file couldn't be read, it is larger than the server takes, or you may not write there. The others were added.",
    fix: "Details on the toast has each file and why. Put that right and drop them again.",
  },
  {
    id: "kit.msg.restored",
    level: "done",
    from: "page",
    title: "Restored {what}",
    detail: "to {where}",
    params: { what: "the file or folder", where: "its folder (none for several)" },
    meaning: "Undoing a move to the trash put it back where it was.",
    fix: "Nothing to do.",
  },
  {
    id: "kit.msg.renamed-back",
    level: "done",
    from: "page",
    title: "Renamed {to} back to {from}",
    params: { to: "the new name", from: "the old name" },
    meaning: "Undoing a rename gave it its first name back.",
    fix: "Nothing to do; Redo renames it again.",
  },
  {
    id: "kit.msg.moved-back",
    level: "done",
    from: "page",
    title: "Moved {what} back to {where}",
    params: {
      what: "the file or folder",
      where: "its folder",
    },
    meaning: "Undoing a move put it back in its folder.",
    fix: "Nothing to do; Redo moves it again.",
  },
  {
    id: "kit.msg.step-failed",
    level: "error",
    from: "page",
    title: "Couldn't {undo} the {step}",
    detail: "{error}{after}",
    params: {
      undo: "undo or redo",
      step: "the step (rename, move, duplicate…)",
      error: "why, as the app's server said",
      after: '" · nothing changed", " · part of it was done", or nothing',
    },
    meaning:
      "The files changed since the step (one is gone, a name is taken), so it can't be undone or redone as it was.",
    fix: "Read the reason. If part of it was done, look at the files in Files; the step leaves the history.",
  },

  // ── What the search lists as not installed ──
  {
    id: "kit.msg.offer-installed",
    level: "done",
    from: "page",
    title: "{package} installed",
    detail: "for you, in every app",
    params: { package: "the package and its version" },
    meaning:
      "The package of something chosen in the search is installed: what it brings is in every app that takes it.",
    fix: "Nothing to do. The Launcher's Packages page lists it, and removes it.",
  },

  // ── Make a package ──
  {
    id: "kit.msg.make-files-unreadable",
    level: "error",
    from: "page",
    title: "Can't read the files",
    detail: "{error}",
    params: { error: "why" },
    meaning: "Make a package from these… couldn't read the chosen files.",
    fix: "Check they are still there, then try again.",
  },
  {
    id: "kit.msg.package-not-made",
    level: "error",
    from: "page",
    title: "{name} can't be made",
    detail: "{error} · nothing was written",
    params: { name: "the package", error: "why, as paperboat package make said" },
    meaning: "paperboat package make refused; nothing was written.",
    fix: "Read the reason (a name taken, a file nothing takes), change it, and make it again.",
  },
  {
    id: "kit.msg.package-made",
    level: "done",
    from: "page",
    title: "{name} made",
    detail: "in {place} · {count}",
    params: { name: "the package and its version", place: "its folder", count: "how many app packages" },
    meaning: "The package is made, not installed (Install it now was off).",
    fix: "Show in Packages installs it; Save as .pbpkg… makes a file to share.",
  },
  {
    id: "kit.msg.package-making",
    level: "info",
    from: "page",
    title: "Making {name}",
    detail: "made in {place} · installing it for you…",
    params: { name: "the package", place: "its folder" },
    meaning: "The package is made and is being installed.",
    fix: "Nothing to do; wait for it.",
  },
  {
    id: "kit.msg.package-installing",
    level: "info",
    from: "page",
    title: "Making {name}",
    detail: "made in {place} · installing: {line}",
    params: { name: "the package", place: "its folder", line: "the install's latest line" },
    meaning: "The package is being installed: the line follows the install.",
    fix: "Nothing to do; wait for it.",
  },
  {
    id: "kit.msg.package-installed",
    level: "done",
    from: "page",
    title: "{name} made",
    detail: "in {place} · installed for you · {count}",
    params: { name: "the package and its version", place: "its folder", count: "how many app packages went in" },
    meaning: "The package is made and installed: its app packages are in every app that takes them.",
    fix: "Nothing to do.",
  },
  {
    id: "kit.msg.package-no-addon",
    level: "warning",
    from: "page",
    title: "{name} made",
    detail: "in {place} · installed, but no app package went in · paperboat package status {package}",
    params: { name: "the package and its version", place: "its folder", package: "the package's name" },
    meaning: "The package installed, but none of its app packages went in: they were skipped or wait for something.",
    fix: "Run paperboat package status with its name to see why.",
  },
  {
    id: "kit.msg.package-not-installed",
    level: "warning",
    from: "page",
    title: "{name} made",
    detail: "in {place} · not installed: {error}",
    params: {
      name: "the package and its version",
      place: "its folder",
      error: "why, as paperboat package install said",
    },
    meaning: "The package is made, but installing it failed.",
    fix: "Read the reason, then Show in Packages to install it from the Launcher.",
  },
  {
    id: "kit.msg.package-saving",
    level: "info",
    from: "page",
    title: "Saving {file}",
    params: { file: "the .pbpkg file" },
    meaning: "The package is being packed into one .pbpkg file.",
    fix: "Nothing to do; wait for it.",
  },
  {
    id: "kit.msg.package-saved",
    level: "done",
    from: "page",
    title: "Saved {file}",
    detail: "{line}",
    params: { file: "the .pbpkg file", line: "where it was written" },
    meaning: "The package is one .pbpkg file you can share: anyone with Paperboat installs it from the Launcher.",
    fix: "Nothing to do.",
  },
  {
    id: "kit.msg.package-not-saved",
    level: "error",
    from: "page",
    title: "Can't save {file}",
    detail: "{error}",
    params: { file: "the .pbpkg file", error: "why" },
    meaning: "Packing the package into a .pbpkg file failed.",
    fix: "Read the reason (a folder that isn't writable), then Save as .pbpkg… again.",
  },
  {
    id: "kit.msg.example-copied",
    level: "done",
    from: "page",
    title: "Copied {name}",
    detail: "to {path}, opening in a new window",
    params: { name: "the example", path: "where it went" },
    meaning: "The example is copied to a folder of yours, where it can change.",
    fix: "Nothing to do; work in the new window.",
  },
  {
    id: "kit.msg.example-in-hub",
    level: "done",
    from: "page",
    title: "Copied {name}",
    detail: "into this hub, at {path}",
    params: { name: "the example", path: "the new folder in the hub" },
    meaning: "The example is copied into a new folder of the shared hub, where it can change.",
    fix: "Nothing to do.",
  },
  {
    id: "kit.msg.example-not-copied",
    level: "error",
    from: "page",
    title: "Couldn't copy {name}",
    detail: "{error}",
    params: { name: "the example", error: "why" },
    meaning: "The example isn't copied.",
    fix: "Read the reason (a folder in the way, or one you can't write), then copy it again.",
  },
  {
    id: "kit.msg.launcher-not-opened",
    level: "error",
    from: "page",
    title: "Can't open the Launcher",
    detail: "{error}",
    params: { error: "why" },
    meaning: "Show in Packages couldn't open Paperboat Launcher.",
    fix: "Check Paperboat is installed, then open the Launcher yourself.",
  },
  {
    id: "kit.msg.capture-not-this-tab",
    level: "error",
    from: "page",
    title: "The browser shared {surface}, not this tab",
    detail: "Nothing was captured. Try again, and choose this tab when the browser asks.",
    params: { surface: "something else" },
    meaning:
      "Screenshot and annotate captures only the tab it runs in, since its marks name this window's parts. In the browser's prompt another tab, a window or the whole screen was chosen, so the kit stopped sharing it at once and kept nothing.",
    fix: "Try again, and in the browser's prompt choose this tab (the one named after the app).",
  },
  {
    id: "kit.msg.arrow-drag",
    level: "info",
    from: "page",
    title: "Drag to draw an arrow",
    detail: "Shift keeps to 45° steps",
    meaning: "The arrow goes from where you press to where you let go; a click alone draws none.",
    fix: "Press where the arrow starts, drag, and let go where its head goes.",
  },
  {
    id: "kit.msg.mark-part-key",
    level: "info",
    from: "page",
    title: "Hold {key} to mark a part of the app",
    params: { key: "Ctrl, or ⌘ on a Mac" },
    meaning:
      "Box, Focus, Redact and Crop are drawn by hand. With the key held, the part of the app under the pointer shows, and a click takes it: Retake then moves the mark with that part.",
    fix: "Hold the key and click the part.",
  },
  {
    id: "kit.msg.mark-part-keys",
    level: "info",
    from: "page",
    title: "Arrow keys choose a part of the app, Enter marks it",
    meaning:
      "The keyboard's way to mark a part, with Box, Focus, Redact or Crop chosen and the focus on the screenshot.",
    fix: "Choose a part with the arrow keys, Home or End, then press Enter.",
  },
  {
    id: "kit.msg.mark-handles",
    level: "info",
    from: "page",
    title: "{mark}: the handles resize it, arrow keys move it",
    params: { mark: "the selected mark's name" },
    meaning: "The selected box, redaction, focus area or pen stroke has handles round it.",
    fix: "Drag a handle to resize it, or the mark to move it.",
  },
  {
    id: "kit.msg.no-marks",
    level: "info",
    from: "page",
    title: "No marks yet",
    detail: "Pick a tool, then draw on the image.",
    meaning: "Nothing has been drawn on the screenshot or picture.",
    fix: "Pick a tool from the strip and draw.",
  },
  {
    id: "kit.msg.retake",
    level: "info",
    from: "page",
    title: "Capture the window again: a mark on a part follows it, the others stay",
    meaning: "Retake takes a new screenshot with the same choices and keeps the marks.",
    fix: "Retake after the window changed.",
  },
  {
    id: "kit.msg.retaken",
    level: "done",
    from: "page",
    title: "Retaken",
    detail: "Marks on a part moved with it; the others are where they were",
    meaning: "The screenshot was taken again and every mark is on it.",
    fix: "Nothing to do.",
  },
  {
    id: "kit.msg.retaken-gone",
    level: "warning",
    from: "page",
    title: "Retaken, with parts gone",
    detail: "Waiting for a part: {gone} of {marks} marks",
    params: { gone: "how many marks wait", marks: "how many marks there are" },
    meaning: "A part that a mark was on isn't in the window now, so the mark waits, dashed, where it was.",
    fix: "In the list, put the mark on another part, keep it where it was, or delete it. Save waits for this.",
  },

  // ── A folder's Boards (board/useFolderBoards.ts, useBoards.ts, FolderBoard.tsx) ──
  {
    id: "kit.msg.board-card-added",
    level: "done",
    from: "page",
    title: "{card} added to {board}",
    params: { card: "a card", board: "the Board" },
    meaning:
      "What was dragged out of the panel was let go on a Board, and the Board's file was written with its card. A live card follows each run; a pinned one keeps the run it came from.",
    fix: "Show goes to the Board, where the card settles in its place; Undo takes it off again.",
  },
  {
    id: "kit.msg.board-card-there",
    level: "done",
    from: "page",
    title: "{card} is on {board} already",
    params: { card: "the card", board: "the Board" },
    meaning:
      "What was dragged to the Board has a card there already that shows the same, so no second one is added. Show goes to the card there.",
    fix: "Nothing to do. To have it twice, pin the card there and drop it again.",
  },
  {
    id: "kit.msg.board-cards-there",
    level: "done",
    from: "page",
    title: "{card} are on {board} already",
    params: { card: "the cards", board: "the Board" },
    meaning:
      "The several things dragged to the Board have a card there already that shows the same, so no second one is added. Show goes to the card there.",
    fix: "Nothing to do. To have it twice, pin the card there and drop it again.",
  },
  {
    id: "kit.msg.board-card-removed",
    level: "done",
    from: "page",
    title: "{card} removed from {board}",
    params: { card: "a card", board: "the Board" },
    meaning:
      "A card was taken off the Board (its ×, or Delete on it), and the Board's file was written without it. What it showed is not touched.",
    fix: "Undo puts the card back where it was, at its size.",
  },
  {
    id: "kit.msg.board-removed",
    level: "done",
    from: "page",
    title: "{board} removed",
    params: { board: "the Board" },
    meaning: "The Board was removed (its ⋮ › Remove board), and its file with it.",
    fix: "Undo brings the Board back, with every card on it.",
  },
  {
    id: "kit.msg.board-gone",
    level: "warning",
    from: "page",
    title: "{board} was removed, so this change isn't kept",
    params: { board: "the Board" },
    meaning:
      "Another page on the same folder removed the Board (or renamed it, or its file was deleted) before this page's change reached it. The Board isn't written again, so the removal holds; the page takes it off too.",
    fix: "Undo the removal where it was made, if it shouldn't have gone, then make the change again.",
  },
  {
    id: "kit.msg.board-write-failed",
    level: "error",
    from: "page",
    title: "{board} isn't saved: {why}",
    detail: "{app} keeps the change and tries again until it is written",
    params: { board: "the Board", why: "why its file couldn't be written", app: "the app's name" },
    meaning:
      "The Board's file couldn't be written (the file or its folder is read-only, or the disk is full). The app keeps the Board as it shows and tries again every few seconds while it is open; a note says when it is saved.",
    fix: "Make the folder writable again, or free some room. Closing the app before then loses the change.",
  },
  {
    id: "kit.msg.board-write-saved",
    level: "done",
    from: "page",
    title: "{board} is saved",
    params: { board: "the Board" },
    meaning: "A Board that couldn't be written before is written now, with every change made meanwhile.",
    fix: "Nothing to do.",
  },
  {
    id: "kit.msg.board-file-bad",
    level: "error",
    from: "page",
    title: "{file}.toml isn't a Board file ({why}); {app} leaves it as it is",
    params: {
      file: "the Board's file name, without .toml",
      why: "what is wrong with the file, with its line",
      app: "the app",
    },
    meaning:
      "A file where the folder's Boards are kept doesn't read as a Board (it was edited by hand, or by another version). It isn't changed or replaced, so nothing in it is lost.",
    fix: "Correct the file, or remove it; the Board's file is a plain TOML file.",
  },

  // ── The people of a hub on a server (hub/useHubPeople.ts) ──
  {
    id: "kit.msg.hub-joined",
    level: "done",
    from: "page",
    title: "{name} has joined",
    params: { name: "a person" },
    meaning: "Somebody new is in this hub: they opened the link of an invitation and joined.",
    fix: "Nothing to do. People, in the hub's window, lists who is here, and the host can remove somebody there.",
  },
  {
    id: "kit.msg.hub-invitation-not-made",
    level: "error",
    from: "page",
    title: "Couldn't make the invitation",
    detail: "{error}",
    params: { error: "why" },
    meaning: "Invite… got no link from the hub, so nobody was invited.",
    fix: "Read the reason, then try again.",
  },
  {
    id: "kit.msg.hub-invitation-not-changed",
    level: "error",
    from: "page",
    title: "Couldn't change the invitation",
    detail: "{error}",
    params: { error: "why" },
    meaning: "The invitation is as it was: for how many people, what they may do and until when.",
    fix: "Read the reason, then choose again.",
  },
  {
    id: "kit.msg.hub-invitation-not-taken-back",
    level: "error",
    from: "page",
    title: "Couldn't take the invitation back",
    detail: "{error}",
    params: { error: "why" },
    meaning: "The invitation's link still works.",
    fix: "Read the reason, then use Take back under People, in Invitations.",
  },
  {
    id: "kit.msg.hub-access-not-changed",
    level: "error",
    from: "page",
    title: "Couldn't change what {name} may do",
    detail: "{error}",
    params: { name: "a person", error: "why" },
    meaning: "That person may do what they could before.",
    fix: "Read the reason, then choose again under People.",
  },
  {
    id: "kit.msg.hub-not-removed",
    level: "error",
    from: "page",
    title: "Couldn't remove {name}",
    detail: "{error}",
    params: { name: "a person", error: "why" },
    meaning: "That person is still in the hub.",
    fix: "Read the reason, then use Remove… under People again.",
  },

  // ── The container engine (engineMessages.ts; runtimes/engineNotices.ts says when each shows) ──
  ...ENGINE_MESSAGES,
] as const satisfies readonly MessageSpec[];

export type KitMessageId = (typeof KIT_MESSAGES)[number]["id"];
const KIT_BY_ID = new Map<string, MessageSpec>(KIT_MESSAGES.map((m) => [m.id, m]));

/** One of the kit's messages as a toast (its words, its state, its `msg`): Learn more comes from the app's DocsScope,
 *  its entry in the app's Messages (the app's messages.json carries the kit's). */
export const kitToast = (id: KitMessageId, params: MessageParams = {}): ToastNews =>
  messageToast(KIT_BY_ID.get(id)!, params);
