// The page pillBrowser.test.ts drives in Chromium: a pill in every kind of box the apps put one in, each box `?w=`
// wide. A section's data-case names it.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/packages/packages.css";
import "../src/toolkits/toolkits.css";
import { ItemList, NameTags, Pill, SettingRow } from "../src/index.ts";
import { ToolkitList } from "../src/toolkits/index.ts";

const width = `${new URLSearchParams(location.search).get("w") ?? 900}px`;
const LONG = "downloading 12.3 of 45.0 MB";
const NAME = "a very long name of its own that no narrow box has the room for";
const running = <Pill state="live" label="2 running" />;
const mark = <div style={{ width: 56, height: 56, flex: "none" }} />;

const cases = {
  // beside a fixed mark, as on an app's card
  card: (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
      {mark}
      <Pill state="working" label={LONG} />
    </div>
  ),
  block: <Pill state="working" label={LONG} />,
  column: (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <Pill state="working" label={LONG} />
    </div>
  ),
  // a table whose first column takes what the others leave, and a plain one
  held: (
    <table className="table">
      <tbody>
        <tr>
          <td style={{ width: "100%", maxWidth: 0, overflow: "hidden" }}>{NAME}</td>
          <td>
            <span>{running}</span>
          </td>
          <td>123 MB</td>
        </tr>
      </tbody>
    </table>
  ),
  table: (
    <table className="table">
      <tbody>
        <tr>
          <td>{NAME}</td>
          <td>{running}</td>
        </tr>
      </tbody>
    </table>
  ),
  list: (
    <ItemList
      flush
      single
      label="List"
      chosen={[]}
      onChoose={() => {}}
      items={[{ id: "a", name: NAME, mark: "A", end: running }]}
    />
  ),
  toolkits: <ToolkitList toolkits={[{ name: NAME, installed: true }]} onSelect={() => {}} />,
  setting: (
    <SettingRow label="Carries" hint={NAME}>
      <Pill label="guaranteed" />
    </SettingRow>
  ),
  head: <NameTags name={NAME} keep={<span>{running}</span>} />,
  // at the end of a window's bar
  bar: (
    <div className="win">
      <header className="bar">
        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{NAME}</span>
        <div className="bend">{running}</div>
      </header>
    </div>
  ),
};

createRoot(document.getElementById("root")!).render(
  Object.entries(cases).map(([k, el]) => (
    <section key={k} data-case={k} style={{ width, marginBottom: 12 }}>
      {el}
    </section>
  )),
);
