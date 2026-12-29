import assert from "node:assert/strict";
import { test } from "node:test";
import { keyAction, type Command } from "../src/commands/commands.ts";
import {
  addRecent,
  fileMenu,
  parseRecent,
  recentFor,
  recentMenu,
  RECENT_MAX,
  tilde,
  under,
  untilde,
  when,
  type RecentEntry,
  inPaperboatWindow,
} from "../src/workspace/workspaceModel.ts";
import {
  legacyPatch,
  loadSettings,
  parseSettings,
  settingPatch,
  takes,
  type SettingsIO,
} from "../src/workspace/settings.ts";
import { isOpening } from "../src/hub/hubModel.ts";
import { SETTINGS } from "../src/settings/settingsSchema.ts";

const R = (kind: RecentEntry["kind"], path: string, at: number, app?: string): RecentEntry => ({ kind, path, at, app });
const store = {
  version: 1 as const,
  recent: [
    R("file", "/p/a.jl", 50, "julix"),
    R("folder", "/p", 40, "julix"),
    R("hub", "/h/lab", 30, "malachite"),
    R("file", "/p/b.psf", 20, "simplicial"),
  ],
};

test("adding puts the entry first, once per kind and path, and keeps 40", () => {
  const s = addRecent(store, R("folder", "/p", 60, "simplicial"));
  assert.deepEqual(
    s.recent.map((e) => `${e.kind}:${e.path}`),
    ["folder:/p", "file:/p/a.jl", "hub:/h/lab", "file:/p/b.psf"],
  );
  assert.equal(addRecent(s, R("file", "/p", 70)).recent.length, 5); // a file and a folder at one path are two entries
  let big = parseRecent(null);
  for (let i = 0; i < 50; i++) big = addRecent(big, R("file", `/f${i}`, i));
  assert.equal(big.recent.length, RECENT_MAX);
  assert.equal(big.recent[0].path, "/f49");
});

test("a broken recent.json reads as an empty list, and bad entries drop", () => {
  assert.deepEqual(parseRecent("nonsense"), { version: 1, recent: [] });
  assert.deepEqual(
    parseRecent({
      recent: [{ kind: "disk", path: "/x", at: 1 }, { kind: "file", path: "", at: 1 }, R("file", "/ok", 1)],
    }).recent.map((e) => e.path),
    ["/ok"],
  );
  assert.equal(parseSettings({ theme: "dark" }).theme, "dark");
  assert.equal(parseSettings({}).theme, "system");
});

test("an app shows every folder and hub, and only its own files", () => {
  const j = recentFor(store, "julix");
  assert.deepEqual(
    j.files.map((e) => e.path),
    ["/p/a.jl"],
  );
  assert.equal(j.folders.length + j.hubs.length, 2);
  assert.equal(recentFor(store, "julix", { hubs: false }).hubs.length, 0); // no Malachite, no hub
  assert.equal(recentFor(store, "malachite", { folders: false }).folders.length, 0);
});

test("Open recent: folders and hubs newest first, the app's files, Clear recent", () => {
  const m = recentMenu(
    recentFor(store, "simplicial"),
    () => {},
    () => {},
  );
  const labels = m.map((e) => (e === "-" ? "-" : "group" in e ? `#${e.group}` : "note" in e ? e.note : e.label));
  assert.deepEqual(labels, ["#Folders and hubs", "p", "lab", "#Files", "b.psf", "-", "Clear recent"]);
  assert.deepEqual(
    recentMenu(
      recentFor(parseRecent(null), "julix"),
      () => {},
      () => {},
    ),
    [{ note: "Nothing opened yet" }],
  );
});

test("a hub is the hub glyph in Open recent and in the File menu; a folder keeps its folder", () => {
  const icons = recentMenu(
    recentFor(store, "simplicial"),
    () => {},
    () => {},
  ).flatMap((e) => (e !== "-" && "label" in e && e.icon ? [[e.label, e.icon]] : []));
  assert.deepEqual(icons.slice(0, 2), [
    ["p", "folder"],
    ["lab", "hub"],
  ]);
  assert.equal(menu().find((c) => c.id === "file.connect")?.icon, "hub");
});

test("how long ago, in words", () => {
  const now = 1_764_150_000;
  assert.equal(when(now - 10, now), "now");
  assert.equal(when(now - 7200, now), "2 h ago");
  assert.equal(when(now - 86400 - 60, now), "yesterday");
  assert.equal(when(now - 3 * 86400, now), "3 d ago");
  assert.equal(tilde("/home/me/projects", "/home/me"), "~/projects");
  assert.equal(tilde("/home/meow", "/home/me"), "/home/meow");
  // its inverse, for a path typed (paperboat-ui#280)
  assert.equal(untilde("~/projects", "/home/me"), "/home/me/projects");
  assert.equal(untilde("~", "/home/me"), "/home/me");
  assert.equal(untilde("~/a", "/home/me/"), "/home/me/a");
  assert.equal(untilde("~me/a", "/home/me"), "~me/a");
  assert.equal(untilde("/srv/~/a", "/home/me"), "/srv/~/a");
  assert.equal(untilde("~/a"), "~/a");
  for (const p of ["/home/me/projects", "/home/me", "/srv/x"])
    assert.equal(untilde(tilde(p, "/home/me"), "/home/me"), p);
});

const run = () => {};
const menu = (o: Partial<Parameters<typeof fileMenu>[0]> = {}) =>
  fileMenu({
    noun: "script",
    workspace: null,
    file: false,
    hubs: true,
    recent: [],
    onNew: run,
    onOpenFile: run,
    onOpenFolder: run,
    onConnect: run,
    onSave: run,
    onSaveAs: run,
    onCloseFile: run,
    onCloseWorkspace: run,
    onSettings: run,
    ...o,
  });

test("the File menu: the same items in the same order, greyed with why", () => {
  assert.deepEqual(
    menu().map((c) => c.label),
    [
      "New script",
      "Open file…",
      "Open folder…",
      "Open recent",
      "Connect to a hub…",
      "Save",
      "Save as…",
      "Close file",
      "Close folder",
      "Settings…",
    ],
  );
  const save = menu().find((c) => c.id === "file.save")!;
  assert.equal(save.enabled, false);
  assert.equal(save.why, "no file open");
  assert.equal(menu().find((c) => c.id === "file.closeWorkspace")!.why, "no folder open");
  assert.equal(
    menu({ workspace: { kind: "hub", root: "/h/lab", name: "lab", hub: "1" } }).find(
      (c) => c.id === "file.closeWorkspace",
    )!.label,
    "Close hub",
  );
  assert.ok(!menu({ hubs: false }).some((c) => c.id === "file.connect")); // no Malachite, no hub
  assert.equal(menu({ hubOnly: true }).find((c) => c.id === "file.connect")!.label, "Open a hub…");
});

const K = (key: string, ctrl = false, shift = false) => ({
  key,
  ctrlKey: ctrl,
  metaKey: false,
  altKey: false,
  shiftKey: shift,
});

test("Open folder is Ctrl Shift O; Ctrl K opens the search at once, nothing waits for a second stroke", () => {
  const cmds: Command[] = [
    ...menu(),
    { id: "search", label: "Search", menu: "view", group: "s", chord: { key: "k", ctrl: true }, run },
  ];
  assert.equal(keyAction(cmds, K("k", true)).run?.id, "search");
  assert.equal(keyAction(cmds, K("O", true, true)).run?.id, "file.openFolder");
  assert.equal(keyAction(cmds, K("o", true)).run?.id, "file.open");
  assert.equal(keyAction(cmds, K("x")).run, undefined);
});

test("Open recent tells two files of the same name apart by their folder", () => {
  let store = parseRecent(null);
  for (const path of ["/p/tank-level/identify.jl", "/p/pendulum/identify.jl", "/p/pendulum/sweep.jl"])
    store = addRecent(store, { kind: "file", path, app: "julix", at: 1 });
  const items = recentMenu(
    recentFor(store, "julix"),
    () => {},
    () => {},
  ).filter((e) => typeof e === "object" && "label" in e) as { label: string; meta?: string }[];
  assert.deepEqual(
    items.filter((i) => i.label !== "Clear recent").map((i) => [i.label, i.meta]),
    [
      ["sweep.jl", undefined],
      ["identify.jl", "pendulum"],
      ["identify.jl", "tank-level"],
    ],
  );
});

test("an open shows on its own entry: a hub by its id (not a file in it), anything by its path", () => {
  const hub: RecentEntry = { kind: "hub", path: "/h/lab", hub: "h_1", at: 1 },
    file: RecentEntry = { kind: "file", path: "/h/lab/a.md", hub: "h_1", at: 1 };
  assert.equal(isOpening({ name: "lab", hub: "h_1" }, hub), true);
  assert.equal(isOpening({ name: "lab", hub: "h_1" }, file), false);
  assert.equal(isOpening({ name: "lab", hub: "h_1" }, { id: "h_1" }), true); // a hub's row in Start and the well
  assert.equal(isOpening({ name: "a.md", path: "/h/lab/a.md" }, file), true);
  assert.equal(isOpening(null, hub), false);
  assert.equal(isOpening({ name: "p", path: "/p" }, { kind: "folder", path: "/q" }), false);
});

test("settings.json through the schema: each key's default, a value it doesn't take is the default, other keys dropped", () => {
  const s = parseSettings({
    theme: "dark",
    scale: 3,
    open: "window",
    "malachite.noteSize": 1.25,
    "simplicial.minimap": "yes",
    nonsense: 1,
  });
  assert.equal(s.theme, "dark");
  assert.equal(s.scale, 1);
  assert.equal(s.open, "window");
  assert.equal(s["malachite.noteSize"], 1.25);
  assert.equal(s["simplicial.minimap"], true);
  assert.equal(s["launcher.updates"], "off");
  // Malachite's one-mode switch (malachite#141) is gone: a settings.json that still has it reads without it
  assert.equal("malachite.blocks" in parseSettings({ "malachite.blocks": true }), false);
  assert.equal("nonsense" in s, false);
  for (const spec of SETTINGS) assert.ok(takes(spec, spec.default), `${spec.key}'s default is one it takes`);
});

test("a change is a patch of its key alone, and only a value the schema takes", () => {
  assert.deepEqual(settingPatch("theme", "dark"), { theme: "dark" });
  assert.deepEqual(settingPatch("theme", "pink"), {});
  assert.deepEqual(settingPatch("keepMinutes", 2000), {});
  assert.deepEqual(settingPatch("nonsense", 1), {});
  // two apps' patches on one file: each key as its last writer left it (the servers merge a patch over the file)
  const file = { ...{ theme: "light", scale: 1 }, ...settingPatch("theme", "dark"), ...settingPatch("scale", 1.25) };
  assert.deepEqual(file, { theme: "dark", scale: 1.25 });
});

test("the old copies move into the file once: only keys it doesn't hold, the first old key with a value it takes", () => {
  const local: Record<string, unknown> = {
    "paperboat.theme": "dark",
    "articula.scale": 1.25,
    "malachite.noteSize": 9,
    "paperboat.launcher.updates": "ask",
  };
  const { patch, found } = legacyPatch({ scale: 0.75 }, (k) => local[k]);
  assert.deepEqual(patch, { theme: "dark", "launcher.updates": "ask" }); // scale: the file has one; 9: not a size it takes
  assert.deepEqual(found.sort(), [
    "articula.scale",
    "malachite.noteSize",
    "paperboat.launcher.updates",
    "paperboat.theme",
  ]);
  assert.deepEqual(
    legacyPatch(null, () => undefined),
    { patch: {}, found: [] },
  );
});

// the panes, rendered as an app bundles them (esbuild; Node can't read JSX)
test("Settings: General is the same everywhere; an app's page draws its schema section, a control per kind", async () => {
  const { build } = await import("esbuild");
  const path = await import("node:path"),
    { pathToFileURL } = await import("node:url");
  const out = path.join(import.meta.dirname, "../node_modules/.cache/settings-test.mjs");
  await build({
    stdin: {
      contents:
        'export { AppSettings, GeneralSettings } from "./src/settings/Settings.tsx"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
      resolveDir: path.join(import.meta.dirname, ".."),
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    outfile: out,
    jsx: "automatic",
    logLevel: "silent",
  });
  const { h, html, AppSettings, GeneralSettings } = await import(pathToFileURL(out).href);
  const s = parseSettings({ theme: "dark", "malachite.noteSize": 1.1 }),
    set = () => {};
  const general: string = html(h(GeneralSettings, { settings: s, set }));
  for (const t of ["Theme", "Interface scale", "Where the other app opens", "Keep the previous app running"])
    assert.ok(general.includes(t), t);
  const mal: string = html(h(AppSettings, { app: "malachite", settings: s, set }));
  assert.match(mal, /Note text size/);
  assert.match(mal, /aria-checked="true"[^>]*>110 %/);
  assert.match(html(h(AppSettings, { app: "simplicial", settings: s, set })), /role="switch"[^>]*aria-checked="true"/);
  assert.equal(html(h(AppSettings, { app: "julix", settings: s, set })), ""); // no section: no page part
});

test("General is drawn from the schema: every general setting has its row, under its heading", async () => {
  const { build } = await import("esbuild");
  const path = await import("node:path"),
    { pathToFileURL } = await import("node:url");
  const out = path.join(import.meta.dirname, "../node_modules/.cache/settings-general-test.mjs");
  await build({
    stdin: {
      contents:
        'export { GeneralSettings } from "./src/settings/Settings.tsx"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
      resolveDir: path.join(import.meta.dirname, ".."),
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    outfile: out,
    jsx: "automatic",
    logLevel: "silent",
  });
  const { h, html, GeneralSettings } = await import(pathToFileURL(out).href);
  const m: string = html(h(GeneralSettings, { settings: parseSettings({}), set: () => {} }));
  for (const s of SETTINGS.filter((x) => x.page === "general")) {
    assert.ok(m.includes(`<h3>${s.section}</h3>`), s.section);
    if (!("view" in s)) assert.ok(m.includes(s.label.replace(/'/g, "&#x27;")), s.label);
  }
});

// a page's localStorage, and a server whose GET and PUT can fail
function page(local: Record<string, string>) {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => (k in local ? local[k] : null),
    removeItem: (k: string) => void delete local[k],
  };
  return local;
}
const server = (file: Record<string, unknown> | null, o: { putFails?: boolean } = {}) => {
  const puts: unknown[] = [];
  let push: ((raw: unknown) => void) | undefined;
  const io: SettingsIO = {
    get: async () => {
      if (!file) throw new Error("no server");
      return file;
    },
    // as `paperboat settings set` merges: "$fill" only what the file hasn't (a table by name), else every key
    put: async (p) => {
      puts.push(p);
      if (o.putFails) throw new Error("refused");
      const { $fill, ...rest } = p as Record<string, unknown>,
        next: Record<string, unknown> = { ...file };
      for (const [k, v] of Object.entries(rest)) {
        const had = next[k];
        if (!$fill || had === undefined) next[k] = v;
        else if (had && typeof had === "object" && v && typeof v === "object")
          next[k] = { ...(v as object), ...(had as object) };
      }
      file = { ...next, rev: Number(file!.rev ?? 0) + 1 };
      return file;
    },
    watch: (on) => {
      push = on;
      return () => {};
    },
  };
  return { io, puts, push: (raw: unknown) => push!(raw), file: () => file };
};

test("the old copies move only into a file that was read, and go only once it has them", async () => {
  // no answer: nothing is written over the file, the copies stay for next time
  let local = page({ "malachite.noteSize": "1.25", "paperboat.theme": '"dark"' });
  let srv = server(null);
  let got = await loadSettings(srv.io);
  assert.deepEqual(srv.puts, []);
  assert.deepEqual(Object.keys(local).sort(), ["malachite.noteSize", "paperboat.theme"]);
  assert.equal(got.first["malachite.noteSize"], 1);
  // the PUT fails: this visit has them, the copies stay
  local = page({ "malachite.noteSize": "1.25" });
  srv = server({ version: 1, rev: 3 }, { putFails: true });
  got = await loadSettings(srv.io);
  assert.equal(got.first["malachite.noteSize"], 1.25);
  assert.deepEqual(Object.keys(local), ["malachite.noteSize"]);
  // it goes through: the file has them, the copies go; a key the file holds is never overwritten
  local = page({ "malachite.noteSize": "1.25", "paperboat.theme": '"dark"' });
  srv = server({ version: 1, rev: 3, theme: "light" });
  got = await loadSettings(srv.io);
  assert.deepEqual(srv.puts, [{ "malachite.noteSize": 1.25, $fill: true }]);
  assert.deepEqual(Object.keys(local), []);
  assert.equal(got.first.theme, "light");
  assert.equal(got.first.rev, 4);
});

test("loadSettings listens before it reads: a change pushed meanwhile isn't lost, an older copy never wins", async () => {
  page({});
  const srv = server({ version: 1, rev: 5, theme: "light" });
  const io = {
    ...srv.io,
    get: async () => {
      srv.push({ version: 1, rev: 6, theme: "dark" });
      return { version: 1, rev: 5, theme: "light" };
    },
  };
  const got = await loadSettings(io);
  assert.equal(got.first.theme, "dark"); // pushed while the GET was out, and newer
  const seen: string[] = [];
  got.follow((s) => seen.push(s.theme));
  srv.push({ version: 1, rev: 4, theme: "system" }); // older: ignored
  srv.push({ version: 1, rev: 7, theme: "light" });
  assert.deepEqual(seen, ["dark", "light"]);
});

test("an app's other old place (its TOML's editor) moves once, only for keys the file lacks", async () => {
  page({});
  const srv = server({ version: 1, rev: 1, "editor.keymap": "helix" });
  const io = {
    ...srv.io,
    legacy: async () => ({ "editor.keymap": "vim", "editor.fontSize": 14, "editor.font": "comic" }),
  };
  const got = await loadSettings(io);
  assert.deepEqual(srv.puts, [{ "editor.keymap": "vim", "editor.fontSize": 14, $fill: true }]); // a font it doesn't take never goes in
  assert.equal(srv.file()!["editor.fontSize"], 14); // the file's own keymap stays: the CLI's fill-in
  assert.equal(got.first["editor.keymap"], "helix");
});

test("two apps' old TOMLs move in either order: both users' choices kept, themes merged by name, the first set wins", async () => {
  const { editorFromToml } = await import("../src/editor/useEditorSettings.ts");
  const julix = '[editor]\nkeymap = "vim"\ntheme = "mine"\n\n[themes.mine]\nbase = "fleet"\nkeyword = "#ff9e64"\n';
  const malachite =
    '[editor]\nkeymap = "helix"\nline_height = 24\ntheme = "paper2"\n\n[themes.paper2]\nbase = "paperboat"\n';
  for (const [first, second] of [
    [julix, malachite],
    [malachite, julix],
  ]) {
    page({});
    const srv = server({ version: 1, rev: 0 });
    const said: string[] = [],
      info = console.info;
    console.info = (m: string) => void said.push(m);
    try {
      await loadSettings({ ...srv.io, legacy: async () => editorFromToml(first) });
      await loadSettings({ ...srv.io, legacy: async () => editorFromToml(second) });
    } finally {
      console.info = info;
    }
    const f = srv.file()!,
      firstIsJulix = first === julix;
    assert.equal(f["editor.keymap"], firstIsJulix ? "vim" : "helix", "both set it: the first stays");
    assert.equal(f["editor.theme"], firstIsJulix ? "mine" : "paper2");
    assert.equal(f["editor.lineHeight"], 24, "only Malachite's set it: moved whichever came first");
    assert.deepEqual(Object.keys(f["editor.themes"] as object).sort(), ["mine", "paper2"], "both users' themes");
    assert.ok(
      said.some((m) => m.includes("editor.keymap")),
      "the one that isn't moved is said",
    );
  }
});

test("an app's old place is moved once: marked in the file, never read again, so a theme removed since stays removed", async () => {
  page({});
  const srv = server({ version: 1, rev: 0 });
  let reads = 0;
  const legacy = async () => {
    reads++;
    return { "editor.themes": { mine: { base: "fleet" } } };
  };
  await loadSettings({ ...srv.io, legacy, legacyName: "julix.toml" });
  assert.equal(srv.file()!["moved.julix.toml"], true);
  assert.deepEqual(srv.file()!["editor.themes"], { mine: { base: "fleet" } });
  srv.file()!["editor.themes"] = {}; // the user removes it
  await loadSettings({ ...srv.io, legacy, legacyName: "julix.toml" });
  assert.equal(reads, 1, "never read again");
  assert.deepEqual(srv.file()!["editor.themes"], {});
  // an old place that couldn't be read isn't marked: the next start tries again
  const other = server({ version: 1, rev: 0 });
  await loadSettings({
    ...other.io,
    legacy: async () => {
      throw new Error("no server");
    },
    legacyName: "malachite.toml",
  });
  assert.equal("moved.malachite.toml" in other.file()!, false);
});

test("two apps moving at once both land, in one fill-in write each; an unreadable old place is neither moved nor marked", async () => {
  page({});
  const srv = server({ version: 1, rev: 0 });
  await Promise.all([
    loadSettings({
      ...srv.io,
      legacy: async () => ({ "editor.themes": { mine: { base: "fleet" } }, "editor.keymap": "vim" }),
      legacyName: "julix.toml",
    }),
    loadSettings({
      ...srv.io,
      legacy: async () => ({ "editor.themes": { paper2: { base: "paperboat" } }, "editor.keymap": "helix" }),
      legacyName: "malachite.toml",
    }),
  ]);
  const f = srv.file()!;
  assert.deepEqual(Object.keys(f["editor.themes"] as object).sort(), ["mine", "paper2"]);
  assert.equal(f["moved.julix.toml"], true);
  assert.equal(f["moved.malachite.toml"], true);
  for (const p of srv.puts) assert.equal((p as Record<string, unknown>).$fill, true); // each its marker with its content
  // a TOML that can't be read: said, nothing moved, not marked
  const other = server({ version: 1, rev: 0 }),
    said: string[] = [],
    warn = console.warn;
  console.warn = (m: string) => void said.push(m);
  try {
    await loadSettings({
      ...other.io,
      legacy: async () => {
        throw new Error("can't read it: line 1");
      },
      legacyName: "articula.toml",
    });
  } finally {
    console.warn = warn;
  }
  assert.equal("moved.articula.toml" in other.file()!, false);
  assert.match(said.join("\n"), /articula\.toml not moved: can't read it/);
});

test("a write's answer is offered as a copy: newer than what was pushed it is taken, older it is not", async () => {
  page({});
  const srv = server({ version: 1, rev: 5, scale: 1 });
  const got = await loadSettings(srv.io);
  const seen: number[] = [];
  got.follow((s) => seen.push(s.scale));
  got.offer({ version: 1, rev: 7, scale: 1.25 }); // this page's write, as written
  srv.push({ version: 1, rev: 6, scale: 1 }); // an older change's copy, late: never undoes it
  got.offer(undefined);
  assert.deepEqual(seen, [1, 1.25]);
});

test("a Paperboat window is one with a shell or, for a remote hub, only window keys; a browser tab has neither", () => {
  const g = globalThis as { window?: unknown };
  const before = g.window;
  try {
    for (const [window, inOne] of [
      [{}, false],
      [{ paperboatShell: {} }, true],
      [{ paperboatWindow: {} }, true],
    ] as const) {
      g.window = window;
      assert.equal(inPaperboatWindow(), inOne, JSON.stringify(window));
    }
  } finally {
    g.window = before;
  }
});

test("under: a path is its folder or lies in it, not one whose name only starts the same", () => {
  assert.deepEqual(
    ["plant", "plant/models/pendulum.mo", "plant-old", "plan", ""].map((p) => under(p, "plant")),
    [true, true, false, false, false],
  );
});
