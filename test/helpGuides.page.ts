// Help with the app's guide, over a site that doesn't answer (helpGuidesBrowser.test.ts).
import "../src/tokens.css";
import "../src/ui.css";
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { appDocs } from "../src/help/appDocs.ts";
import { combineHelp } from "../src/help/docs.ts";
import { HelpWindow } from "../src/help/Help.tsx";
import { matches } from "../src/help/helpModel.ts";

window.fetch = () => Promise.reject(new TypeError("no connection"));
const search = {
  schema: "malachite-reader-search/1",
  pages: [
    {
      page: "guides/simulate",
      title: "Run a simulation",
      headings: ["Choose a solver"],
      ids: ["choose-a-solver"],
      text: "Choose a solver. Run the model with F5.",
      url: "guides/simulate.html",
    },
  ],
};
const docs = appDocs({
  app: "articula",
  ids: [],
  messages: [],
  reader: { base: "docs/", load: async () => search },
});
const own = [{ id: "class:Solver", title: "Solver", kind: "class" }];
const app = {
  items: (q: string) => own.filter((i) => matches(i, q)),
  page: (id: string) => (id === "class:Solver" ? { title: "Solver" } : null),
};
const root = createRoot(document.getElementById("root")!);
let shown = 0;
const open = () =>
  root.render(
    h(HelpWindow, {
      key: ++shown,
      app: "Articula",
      provider: combineHelp(docs.guideHelp(), app),
      onClose: () => root.render(null),
    }),
  );
Object.assign(window, { help: { open, docs: () => docs.docsWindow.get() } });
open();
