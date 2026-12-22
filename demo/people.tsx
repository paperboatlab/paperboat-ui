// People on their own page: `npm run demo`, then open demo/people.html. In each theme: the five colours as a row
// of discs where the people are here, somewhere else and without a connection; the small disc beside a name; two
// people whose names start alike; the sixth and seventh person, whose colours start again; and the small discs beside
// files in a Files tree, before a badge or a warning.
import { EditorState } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import { StrictMode, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { peerLayer } from "../src/editor/peers.ts";
import { FileTree, type FileEntry } from "../src/files/index.ts";
import { PersonDisc, type PersonState } from "../src/people/PersonDisc.tsx";
import { PeopleMenu, type PeopleMenuRow } from "../src/people/PeopleMenu.tsx";

const NAMES = ["Iris", "Jonas", "Kemi", "Luca", "Mira"];
const MENU_ROWS: PeopleMenuRow[] = [
  {
    key: "a:one",
    personId: "a",
    disc: { id: "a", name: "Alex", color: 1, others: ["Alex", "Kemi"] },
    place: "one.jl",
    path: "one.jl",
  },
  {
    key: "a:two",
    personId: "a",
    disc: { id: "a", name: "Alex", color: 1, state: "away", others: ["Alex", "Kemi"] },
    place: "two.jl",
    path: "two.jl",
  },
  {
    key: "b:lost",
    personId: "b",
    disc: { id: "b", name: "Alex", color: 2, state: "lost", label: "Alex · Disconnected since 09:14 · three.jl" },
    place: "Disconnected since 09:14 · three.jl",
  },
  { key: "c:four", personId: "c", disc: { id: "c", name: "Kemi", color: 3 }, place: "four.jl", path: "four.jl" },
  { key: "d:five", personId: "d", disc: { id: "d", name: "Luca", color: 4 }, place: "five.jl", path: "five.jl" },
  { key: "e:six", personId: "e", disc: { id: "e", name: "Mira", color: 5 }, place: "six.jl", path: "six.jl" },
];

// files as Malachite's Files panel draws them, with people open in them
const FILES: FileEntry[] = [
  {
    path: "index.md",
    name: "index.md",
    depth: 0,
    kind: "file",
    badge: "md",
    people: [
      { name: "Iris", color: 1, others: NAMES },
      { name: "Kemi", color: 3, state: "away", others: NAMES },
    ],
  },
  {
    path: "thermocouple-readings-north-wing-final.csv",
    name: "thermocouple-readings-north-wing-final.csv",
    depth: 0,
    kind: "file",
    people: [
      { name: "Jonas", color: 2, others: NAMES },
      { name: "Luca", color: 4, state: "lost", others: NAMES, label: "Luca, not connected" },
    ],
  },
  {
    path: "draft.md",
    name: "draft.md",
    depth: 0,
    kind: "file",
    warn: "not in the hub yet",
    people: [{ name: "Mira", color: 5, others: NAMES }],
  },
  { path: "README.md", name: "README.md", depth: 0, kind: "file" },
];
const STATES: [PersonState, string][] = [
  ["here", "in this note"],
  ["away", "in another note"],
  ["lost", "no connection"],
];

const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, minHeight: 28 };
const words: React.CSSProperties = {
  marginLeft: 10,
  color: "var(--text-muted)",
  font: "var(--size-2xs) var(--font-sans)",
};

const CODE = "model Arm\n  Real angle(start = 0.1);\n  Real speed;\nequation\n  der(angle) = speed;\nend Arm;";

/** A live text with two others in it: a selection with its caret, and a pointer. */
function Peers() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const base = { path: "arm.mo", session: "demo", epoch: 0, version: 1 };
    const event = { ...base, type: "live-presence" };
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: CODE,
        extensions: [
          lineNumbers(),
          peerLayer(
            {
              path: base.path,
              presenceBase: base,
              presenceSubmission: undefined,
              pendingChanges: [],
              confirmedLength: CODE.length,
              subscribe: () => () => {},
            },
            {
              // said again before it would expire
              listenPresence(f) {
                const say = () => {
                  const picked = { selection: { anchor: 17, head: 27 }, pointer: null };
                  f({ ...event, by: "m", name: "Mira", color: 1, value: picked });
                  f({ ...event, by: "j", name: "Jonas", color: 4, value: { selection: null, pointer: { pos: 66 } } });
                };
                say();
                const timer = setInterval(say, 3000);
                return () => clearInterval(timer);
              },
              publish: () => true,
            },
            () => {},
          ),
        ],
      }),
    });
    return () => view.destroy();
  }, []);
  return <div ref={host} style={{ font: "var(--size-xs) var(--font-mono)" }} />;
}

function Side({ theme }: { theme: "light" | "dark" }) {
  return (
    <section
      className={`theme-${theme}`}
      style={{
        display: "grid",
        gap: 14,
        alignContent: "start",
        padding: 22,
        borderRadius: "var(--radius-xl)",
        background: "var(--surface-panel)",
        color: "var(--text)",
        font: "var(--size-sm) / 1.5 var(--font-sans)",
      }}
    >
      <h2 style={{ margin: 0, font: "600 var(--size-md) var(--font-sans)" }}>{theme === "light" ? "Light" : "Dark"}</h2>
      <div style={{ ...row, gap: 8 }}>
        <PeopleMenu rows={MENU_ROWS} open={() => {}} />
        <span style={words}>one row per path, five stable identities, disconnected time and +1 overflow</span>
      </div>
      {STATES.map(([state, said]) => (
        <div key={state} style={row}>
          {NAMES.map((name, i) => (
            <PersonDisc key={name} name={name} color={i + 1} state={state} others={NAMES} />
          ))}
          <span style={words}>{said}</span>
        </div>
      ))}
      <div style={{ ...row, gap: 8 }}>
        <PersonDisc name="Mira" color={5} small others={NAMES} />
        <span>Mira</span>
        <span style={{ ...words, marginRight: 10 }}>the small disc, beside a name</span>
        <PersonDisc name="Jonas" color={2} small others={["Jill"]} />
        <span>Jonas</span>
      </div>
      <div style={{ ...row, gap: 8 }}>
        <PersonDisc name="Jonas" color={2} others={["Jill"]} />
        <PersonDisc name="Jill" color={4} others={["Jonas"]} />
        <span style={words}>two names that start alike: two letters each</span>
      </div>
      <div style={row}>
        {[6, 7].map((n) => (
          <PersonDisc key={n} name={n === 6 ? "Nils" : "Ola"} color={n} label={`person ${n}`} />
        ))}
        <span style={words}>the sixth and seventh person: the first colours again</span>
      </div>
      <div
        style={{
          ...row,
          gap: 8,
          padding: "8px 12px",
          borderRadius: "var(--radius-md)",
          background: "var(--surface-raised)",
          border: "1px solid var(--line)",
        }}
      >
        <PersonDisc name="Iris" color={1} others={NAMES} />
        <PersonDisc name="Kemi" color={3} state="away" others={NAMES} />
        <PersonDisc name="Luca" color={4} state="lost" label="Luca, not connected" others={NAMES} />
        <span style={words}>on a raised card; point at a disc for its name</span>
      </div>
      <div style={{ display: "grid", gap: 6, width: 240 }}>
        <div
          style={{
            padding: 4,
            borderRadius: "var(--radius-md)",
            background: "var(--surface-panel)",
            border: "1px solid var(--line)",
          }}
        >
          <FileTree entries={FILES} closed={false} ariaLabel="Files" actions={{}} />
        </div>
        <span style={{ color: "var(--text-muted)", font: "var(--size-2xs) var(--font-sans)" }}>
          people beside a file in Files: after its name, before its badge or warning
        </span>
      </div>
      <Peers />
    </section>
  );
}

function Page() {
  return (
    <div style={{ background: "var(--surface-ground)", minHeight: "100vh" }}>
      <main style={{ maxWidth: 980, margin: "0 auto", padding: "32px 24px 64px", display: "grid", gap: 28 }}>
        <div style={{ display: "grid", gap: 8 }}>
          <h1 style={{ margin: 0, font: "600 var(--size-xl) / 1.2 var(--font-display)" }}>People</h1>
          <p
            style={{
              margin: 0,
              maxWidth: "70ch",
              color: "var(--text-muted)",
              font: "var(--size-sm) / 1.5 var(--font-sans)",
            }}
          >
            A person is an initial in a disc, in a colour they keep. The disc is filled while they are with you,
            outlined while they are elsewhere, and dashed and grey once their connection is gone. The name is the label,
            so a colour never stands alone.
          </p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 24 }}>
          <Side theme="light" />
          <Side theme="dark" />
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
