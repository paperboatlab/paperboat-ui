// The bar above a web page's source (webPage.ts): the apps can't show the page itself, so they offer the browser. The
// look of ExampleBanner, a line in the bay; the source stays below it.
import { Key } from "../controls/Key.tsx";
import { openInBrowser } from "./webPage.ts";

/** "This is a web page." and Open in browser, above the source of the .html file `path`. */
export function WebPageBar({ path, onOpen = openInBrowser }: { path: string; onOpen?: (path: string) => void }) {
  return (
    <div className="example-banner web-page-bar" role="note" aria-label="A web page">
      <p>
        <span>This is a web page.</span>
      </p>
      <Key size="sm" icon="link-external" title="Open it in your browser" onClick={() => onOpen(path)}>
        <span>Open in browser</span>
      </Key>
    </div>
  );
}
