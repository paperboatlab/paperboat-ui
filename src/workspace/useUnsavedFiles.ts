// The page's unsaved work, said to whoever would close it (paperboat#698): a browser's own "Leave site?"
// (beforeunload), and in a Paperboat window the Launcher's question, which names the files and offers Save.
import { useEffect, useRef } from "react";
import { windowControls } from "../layout/WindowKeys.tsx";

/**
 * Says which files have unsaved work, and how to save them all. Use it once in a page, with every such file.
 * `files`: their names, as the question shows them; empty once nothing would be lost (saved, or given up). `save`
 * writes them all: it resolves once they are written, and rejects with the reason a person reads.
 */
export function useUnsavedFiles(files: readonly string[], save: () => Promise<unknown>): void {
  const latest = useRef(save);
  latest.current = save;
  // leaving the page asks while a file is unsaved; this goes before the names do (the order of the effects)
  const unsaved = files.length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [unsaved]);
  const names = JSON.stringify(files);
  useEffect(() => {
    windowControls()?.unsaved?.(JSON.parse(names) as string[], () => latest.current());
  }, [names]);
  // a part of the page that goes takes its files with it
  useEffect(() => () => windowControls()?.unsaved?.([]), []);
}
