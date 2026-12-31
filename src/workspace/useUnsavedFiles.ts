// The page's unsaved work and running work, said to whoever would close it (paperboat#698): a browser's own
// "Leave site?" (beforeunload), and in a Paperboat window the Launcher's question, which names the files, offers Save,
// and says when closing also stops what is running.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { lastWindow, onWindowCount, toAnotherApp } from "../holdWindow.ts";
import { windowControls } from "../layout/WindowKeys.tsx";

/**
 * Says which files have unsaved work, how to save them all, and whether something is running that closing the last
 * window would stop. Use it once in a page, with every such file. `files`: their names, as the question shows them;
 * empty once nothing would be lost (saved, or given up). `save` writes them all: it resolves once they are written,
 * and rejects with the reason a person reads. `running`: true while a calculation or run is in progress; when closing
 * this window is the last one on its server, the close prompt covers both unsaved changes and stopping it.
 */
export function useUnsavedFiles(files: readonly string[], save: () => Promise<unknown>, running = false): void {
  const latest = useRef(save);
  latest.current = save;
  const isLast = useSyncExternalStore(onWindowCount, lastWindow, lastWindow);
  const stopsRun = running && isLast;
  // leaving the page asks while a file is unsaved, or while closing the last window stops what is running (unless
  // switching to another app); this goes before the names do (the order of the effects)
  const unsaved = files.length > 0;
  useEffect(() => {
    if (!unsaved && !stopsRun) return;
    const ask = (e: BeforeUnloadEvent) => {
      if (unsaved || (lastWindow() && !toAnotherApp())) e.preventDefault();
    };
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [unsaved, stopsRun]);
  const names = JSON.stringify(files);
  useEffect(() => {
    windowControls()?.unsaved?.(JSON.parse(names) as string[], () => latest.current(), stopsRun);
  }, [names, stopsRun]);
  // a part of the page that goes takes its files and running state with it
  useEffect(() => () => windowControls()?.unsaved?.([], undefined, false), []);
}
