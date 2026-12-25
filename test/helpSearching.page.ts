// Help over a search that takes its time (helpSearchingBrowser.test.ts): `window.answer(titles)` ends the one asked.
import "../src/tokens.css";
import "../src/ui.css";
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { HelpWindow } from "../src/help/Help.tsx";

const page = window as unknown as { asked?: string; answer: (titles: string[]) => void };
const provider = {
  items: (query: string) =>
    new Promise<{ id: string; title: string }[]>((done) => {
      page.asked = query;
      page.answer = (titles) => done(titles.map((title) => ({ id: title, title })));
    }),
  page: (id: string) => ({ title: id, text: id }),
};
createRoot(document.getElementById("root")!).render(h(HelpWindow, { app: "Julix", provider, onClose: () => {} }));
