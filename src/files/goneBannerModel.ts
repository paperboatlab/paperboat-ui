// What is said of an open file that isn't there any more (paperboat-ui#826), the same in every app. No DOM.

/** The words for a file that is in the trash (`inTrash`) or just gone: the line over it (`GoneBanner`), and what an app
 *  shows in the file's place, such as code made from it. */
export const goneTitle = (inTrash: boolean) => (inTrash ? "Moved to the trash" : "This file is no longer there");
