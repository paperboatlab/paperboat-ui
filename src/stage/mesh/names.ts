// The files a mesh file names beside itself (a glTF's .bin and pictures, an OBJ's .mtl and its pictures), as names an
// app can be asked for. The file may come from anybody, so a name never leads anywhere but into the app's own folder.

/**
 * The name to ask the app for when the file `of` names `beside`: `beside` from `of`'s folder, "/" between folders, no
 * "." or ".." left. Null when it must not be asked for: a web address or a drive ("https:", "file:", "C:"), a path from
 * the root, one that climbs out of the folder `of`'s own name starts in, or one with a control character or an escaped
 * dot or slash (an app that puts names into addresses would undo it).
 */
export function besideName(of: string, beside: string): string | null {
  const name = beside.trim().replaceAll("\\", "/"); // an OBJ made on Windows
  if (!name || name.startsWith("/") || /^[a-z][a-z0-9+.-]*:|%2e|%2f|%5c|\p{Cc}/iu.test(name)) return null;
  const path = of.replaceAll("\\", "/").split("/").slice(0, -1);
  const root = path[0] === "" ? 1 : 0; // the app's own name may be a path from the root
  for (const step of name.split("/")) {
    if (step === "" || step === ".") continue;
    if (step !== "..") path.push(step);
    else if (path.length > root && path.at(-1) !== "..") path.pop();
    else return null;
  }
  return path.length > root ? path.join("/") : null;
}

/** The name in a glTF's address: it writes "my%20arm.bin". */
export function unescaped(uri: string): string {
  try {
    return decodeURIComponent(uri);
  } catch {
    return uri;
  }
}
