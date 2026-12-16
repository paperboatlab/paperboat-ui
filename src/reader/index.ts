// @paperboatlab/ui/reader: the parts of Malachite reader (malachite#276, paperboat-ui#300), a hub read as a book, for
// Read mode, the site export and its embed, and F1's docs panel. Data in, no app logic: Malachite builds the contents
// and renders the notes, the kit draws the frame. reader.css (in ui.css) holds the styles; readerModel.ts the pure half.
export { Reader } from "./Reader.tsx";
export { ReaderBar, ReaderLockup } from "./ReaderBar.tsx";
export { ReaderContents } from "./ReaderContents.tsx";
export { PrevNext, ReaderPage } from "./ReaderPage.tsx";
export { OnThisPage, useActiveHeading, type ReaderHeading } from "./OnThisPage.tsx";
export * from "./readerModel.ts";
export { DocsKey, DocsPanel } from "./DocsPanel.tsx";
export { GuideMark, GuidesKey, OLDER_SITE, ReaderSearch, UnreleasedBanner, VersionKey } from "./ReaderDocs.tsx";
export { Lightbox, expandKey, useLightbox } from "./Lightbox.tsx";
export { captionOf, fitSize, zoomable, type ImageFacts, type LightboxItem } from "./lightboxModel.ts";
