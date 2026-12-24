// The people of a shared hub's page, for peopleMenuBrowser.test.ts: one here, one gone, one only in the hub.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { HubPeople } from "../src/workspace/SharedHub.tsx";
import { hubView } from "../src/workspace/hubView.ts";

const since = new Date(2026, 11, 24, 14, 5).getTime();
const view = hubView(
  {
    id: "lab",
    name: "Furuta Lab",
    scripts: [],
    apps: [],
    people: [
      { actor: "1", name: "Ada", color: 0, state: "here", document: "models/pendulum.jl" },
      { actor: "2", name: "Kai", color: 2, state: "lost", document: "swing-up.jl", since },
      { actor: "3", name: "Mira", color: 4, state: "away" },
    ],
  },
  "julix",
  "/",
);
createRoot(document.getElementById("root")!).render(
  <HubPeople hub={{ ...view, connected: true } as unknown as Parameters<typeof HubPeople>[0]["hub"]} open={() => {}} />,
);
