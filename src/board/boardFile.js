// A Board kept as a file (`@paperboatlab/ui/board/file`): the TOML in it, what a Board must hold to be one, and the
// name of the file a Board's name makes. Plain JavaScript with no imports, its types in boardFile.d.ts, because a Node
// server runs it as the page does: Julix's server reads and writes the files (boards-server.js), and an app whose server
// isn't Node does it in its page. What a card holds is the app's: `boardFiles` takes its fields.

/** The sizes a card's table names (the grid calls them compact, normal, large and xlarge). */
export const CARD_SIZES = ["S", "M", "L", "XL"];
/** Columns of a Board that doesn't say, and the most it can have (layout.ts takes both from here). */
export const DEFAULT_COLUMNS = 6;
export const MAX_COLUMNS = 24;
const MAX_NAME = 200;

/** Why something isn't a Board, or a card's kept copy; the words say where. */
export class BoardInvalid extends Error {}

const fail = (why) => {
  throw new BoardInvalid(why);
};
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** Reads the fields of the table `o`, each refused (`BoardInvalid`) with `where` it is when it can't be one. */
export function fieldsOf(o, where) {
  const no = (why) => fail(`${where}: ${why}`);
  return {
    value: (key) => o[key],
    fail: no,
    text(key, required = false) {
      const v = o[key];
      if (v === undefined) return required ? no(`${key} is missing`) : undefined;
      if (typeof v !== "string" || (required && !v.trim())) return no(`${key} must be text`);
      return v;
    },
    whole(key, min, max = 1e9) {
      const v = o[key];
      if (v === undefined) return undefined;
      if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max)
        return no(`${key} must be a whole number from ${min}${max < 1e9 ? ` to ${max}` : ""}`);
      return v;
    },
    oneOf(key, of) {
      const v = o[key];
      if (v === undefined) return undefined;
      if (typeof v !== "string" || !of.includes(v)) return no(`${key} must be ${of.join(", ")}`);
      return v;
    },
  };
}

/** Two whole numbers from `min` to `max` (a cell, a span). */
const pair = (v, min, max) =>
  Array.isArray(v) &&
  v.length === 2 &&
  v.every((x) => typeof x === "number" && Number.isInteger(x) && x >= min && x <= max);

/** An app's Boards as files: its cards' own fields (`keys`, in the order they are written; `read`, them read) between
 *  what every card has, which is the kit's: its id, size, place, span and pin. */
export function boardFiles({ keys, read }) {
  const readCard = (v, n) => {
    const where = `card ${n}`;
    if (!isObject(v)) return fail(`${where} must be a table`);
    const f = fieldsOf(v, where);
    const card = { id: f.text("id", true), ...read(f), size: f.oneOf("size", CARD_SIZES) ?? "M" };
    if (v.at !== undefined) {
      if (!pair(v.at, 0, 1e6 - 1)) return f.fail("at must be [column, row], two whole numbers");
      card.at = [v.at[0], v.at[1]];
    }
    if (v.span !== undefined) {
      if (!pair(v.span, 1, MAX_COLUMNS))
        return f.fail(`span must be [columns, rows], two whole numbers from 1 to ${MAX_COLUMNS}`);
      card.span = [v.span[0], v.span[1]];
    }
    const pinned = f.text("pinned");
    if (pinned !== undefined) card.pinned = pinned;
    return card;
  };

  const readBoard = (v) => {
    if (!isObject(v)) return fail("a Board is a table with a name and cards");
    const f = fieldsOf(v, "the Board");
    const name = f.text("name", true).trim();
    if (name.length > MAX_NAME) return f.fail(`name is longer than ${MAX_NAME} letters`);
    const columns = f.whole("columns", 1, MAX_COLUMNS) ?? DEFAULT_COLUMNS;
    const raw = v.card ?? v.cards ?? [];
    if (!Array.isArray(raw)) return f.fail("cards must be a list");
    const cards = raw.map((c, i) => readCard(c, i + 1));
    const seen = new Set();
    for (const c of cards) {
      if (seen.has(c.id)) return fail(`two cards are called ${c.id}`);
      seen.add(c.id);
    }
    return { name, columns, cards };
  };

  const cardLines = (c) => [
    "[[card]]",
    `id = ${quote(c.id)}`,
    ...keys.flatMap((k) => (c[k] === undefined ? [] : [`${k} = ${written(c[k])}`])),
    `size = ${quote(c.size)}`,
    ...(c.at ? [`at = ${written(c.at)}`] : []),
    ...(c.span ? [`span = ${written(c.span)}`] : []),
    ...(c.pinned === undefined ? [] : [`pinned = ${quote(c.pinned)}`]),
  ];

  return {
    readBoard,
    parseBoard: (text) => readBoard(parseToml(text)),
    writeBoard: (b) =>
      `${[`name = ${quote(b.name)}`, `columns = ${b.columns}`, ...b.cards.flatMap((c) => ["", ...cardLines(c)])].join("\n")}\n`,
  };
}

/** The file's name (without `.toml`) a Board's name makes: lower case, each run of anything but letters and digits one
 *  dash, accents kept ("Compare damping" is `compare-damping`, "Été" is `été`). A name with no letter or digit is
 *  `board`. */
export function boardFile(name) {
  const s = name
    .normalize("NFC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return s || "board";
}

/** Whether `file` can be the name of a Board's file: one name, not a path or a hidden file, nothing a file system
 *  mangles. (Hand-made files may have spaces and capitals: those are fine.) */
export function isBoardFile(file) {
  return (
    file.length > 0 &&
    file.length <= 120 &&
    file === file.normalize("NFC") &&
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this refuses
    !/[/\\\0-\x1f\x7f:*?"<>|]/.test(file) &&
    !file.startsWith(".") &&
    !/[. ]$/.test(file)
  );
}

// ---- TOML: read here and not by a package, because an app's server ships without any ----

/** A file that isn't TOML, with the line it stopped at. */
export class TomlError extends Error {}

const table = () => Object.create(null);

const BARE = /[A-Za-z0-9_-]/;
const ESCAPES = {
  b: "\b",
  t: "\t",
  n: "\n",
  f: "\f",
  r: "\r",
  e: "\x1b",
  '"': '"',
  "\\": "\\",
};

/** The TOML of `src` as an object: what TOML 1.0 has (tables, arrays of tables, dotted keys, inline tables, every kind of
 *  string, numbers, dates as the text they are). A `TomlError` says the line it stopped at. */
export function parseToml(src) {
  const s = src.replace(/^\uFEFF/, "");
  let i = 0;
  const line = () => s.slice(0, i).split("\n").length;
  const bad = (why) => {
    throw new TomlError(`line ${line()}: ${why}`);
  };
  const blank = () => {
    while (i < s.length && (s[i] === " " || s[i] === "\t")) i++;
  };
  const comment = () => {
    if (s[i] !== "#") return;
    while (i < s.length && s[i] !== "\n") {
      const c = s.charCodeAt(i);
      if ((c < 0x20 && c !== 9 && c !== 13) || c === 0x7f) bad("a comment can't hold a control character");
      i++;
    }
  };
  /** Blanks, comments and newlines (between lines, and inside an array). */
  const skip = () => {
    for (;;) {
      blank();
      comment();
      if (s[i] === "\r" && s[i + 1] === "\n") i++;
      if (s[i] === "\n") i++;
      else return;
    }
  };
  const eol = () => {
    blank();
    comment();
    if (s[i] === "\r" && s[i + 1] === "\n") i++;
    if (i < s.length && s[i] !== "\n") bad("something follows the value on its line");
  };

  const backslash = (multi) => {
    // s[i] is the backslash
    const c = s[i + 1];
    if (c === undefined) return bad("a string isn't closed");
    if (multi && /[ \t\r\n]/.test(c)) {
      // a backslash at the end of a line takes the line break and the blanks after it
      let j = i + 1;
      while (s[j] === " " || s[j] === "\t" || s[j] === "\r") j++;
      if (s[j] !== "\n") bad("a backslash in a string needs an escape after it");
      while (/[ \t\r\n]/.test(s[j] ?? "x")) j++;
      i = j;
      return "";
    }
    if (c in ESCAPES) {
      i += 2;
      return ESCAPES[c];
    }
    const digits = c === "u" ? 4 : c === "U" ? 8 : c === "x" ? 2 : 0;
    if (!digits) return bad(`\\${c} isn't an escape`);
    const hex = s.slice(i + 2, i + 2 + digits);
    const n = Number.parseInt(hex, 16);
    if (hex.length !== digits || !/^[0-9a-fA-F]+$/.test(hex) || n > 0x10ffff || (n >= 0xd800 && n < 0xe000))
      return bad(`\\${c}${hex} isn't a character`);
    i += 2 + digits;
    return String.fromCodePoint(n);
  };
  const basic = () => {
    i++; // "
    let out = "";
    for (;;) {
      const c = s[i];
      if (c === undefined || c === "\n") return bad("a string isn't closed on its line");
      if (c === '"') {
        i++;
        return out;
      }
      if (c === "\\") out += backslash(false);
      else {
        const k = s.charCodeAt(i);
        if ((k < 0x20 && k !== 9) || k === 0x7f) bad("a string can't hold a control character; write it as an escape");
        out += c;
        i++;
      }
    }
  };
  const literal = () => {
    const end = s.indexOf("'", i + 1);
    const nl = s.indexOf("\n", i + 1);
    if (end < 0 || (nl >= 0 && nl < end)) return bad("a string isn't closed on its line");
    const out = s.slice(i + 1, end);
    i = end + 1;
    return out;
  };
  const multi = (q) => {
    i += 3;
    if (s[i] === "\r" && s[i + 1] === "\n") i++;
    if (s[i] === "\n") i++;
    let out = "";
    for (;;) {
      if (i >= s.length) return bad("a string isn't closed");
      if (s.startsWith(q.repeat(3), i)) {
        let extra = 0; // up to two more quotes belong to the text
        while (s[i + 3 + extra] === q && extra < 2) extra++;
        i += 3 + extra;
        return out + q.repeat(extra);
      }
      if (q === '"' && s[i] === "\\") out += backslash(true);
      else out += s[i++];
    }
  };

  const key = () => {
    const path = [];
    for (;;) {
      blank();
      if (s[i] === '"') path.push(basic());
      else if (s[i] === "'") path.push(literal());
      else {
        const from = i;
        while (i < s.length && BARE.test(s[i])) i++;
        if (i === from) bad("a key is expected");
        path.push(s.slice(from, i));
      }
      blank();
      if (s[i] !== ".") return path;
      i++;
    }
  };

  const bare = () => {
    const from = i;
    while (i < s.length && !/[\s,\]}#]/.test(s[i])) i++;
    let t = s.slice(from, i);
    // a date and time may have a space between them
    if (/^\d{4}-\d\d-\d\d$/.test(t) && /^ \d\d:\d\d/.test(s.slice(i, i + 6))) {
      const m = /^ \d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?/.exec(s.slice(i));
      if (m) {
        t += m[0];
        i += m[0].length;
      }
    }
    if (t === "true") return true;
    if (t === "false") return false;
    if (/^[+-]?(0|[1-9](_?\d)*)$/.test(t)) return Number(t.replace(/_/g, ""));
    if (/^0x[0-9a-fA-F](_?[0-9a-fA-F])*$/.test(t)) return Number.parseInt(t.slice(2).replace(/_/g, ""), 16);
    if (/^0o[0-7](_?[0-7])*$/.test(t)) return Number.parseInt(t.slice(2).replace(/_/g, ""), 8);
    if (/^0b[01](_?[01])*$/.test(t)) return Number.parseInt(t.slice(2).replace(/_/g, ""), 2);
    if (/^[+-]?(0|[1-9](_?\d)*)(\.\d(_?\d)*)?([eE][+-]?\d(_?\d)*)?$/.test(t)) return Number(t.replace(/_/g, ""));
    if (/^[+-]?inf$/.test(t)) return t[0] === "-" ? -Infinity : Infinity;
    if (/^[+-]?nan$/.test(t)) return Number.NaN;
    if (
      /^\d{4}-\d\d-\d\d([Tt ]\d\d:\d\d(:\d\d(\.\d+)?)?([Zz]|[+-]\d\d:\d\d)?)?$/.test(t) ||
      /^\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(t)
    )
      return t;
    return bad(t ? `${t} isn't a value` : "a value is expected");
  };

  const set = (into, path, v) => {
    let t = into;
    for (const k of path.slice(0, -1)) {
      if (t[k] === undefined) t[k] = table();
      const next = t[k];
      if (typeof next !== "object" || next === null || Array.isArray(next)) bad(`${k} is a value, not a table`);
      t = next;
    }
    const last = path[path.length - 1];
    if (last in t) bad(`${path.join(".")} is set twice`);
    t[last] = v;
  };

  const value = (depth = 0) => {
    if (depth > 32) bad("too deep");
    const c = s[i];
    if (c === '"') return s.startsWith('"""', i) ? multi('"') : basic();
    if (c === "'") return s.startsWith("'''", i) ? multi("'") : literal();
    if (c === "[") {
      i++;
      const out = [];
      for (;;) {
        skip();
        if (s[i] === "]") {
          i++;
          return out;
        }
        out.push(value(depth + 1));
        skip();
        if (s[i] === ",") i++;
        else if (s[i] !== "]") bad("a comma or ] is expected in a list");
      }
    }
    if (c === "{") {
      i++;
      const out = table();
      blank();
      if (s[i] === "}") {
        i++;
        return out;
      }
      for (;;) {
        const path = key();
        blank();
        if (s[i] !== "=") bad("= is expected after a key");
        i++;
        blank();
        set(out, path, value(depth + 1));
        blank();
        if (s[i] === ",") {
          i++;
          blank();
        } else if (s[i] === "}") {
          i++;
          return out;
        } else bad("a comma or } is expected in an inline table");
      }
    }
    return bare();
  };

  const root = table();
  const defined = new Set();
  let here = root;
  /** The table at `path` from the root, made on the way; an array of tables gives its last. */
  const walk = (path) => {
    let t = root;
    for (const k of path) {
      if (t[k] === undefined) t[k] = table();
      let next = t[k];
      if (Array.isArray(next)) next = next[next.length - 1];
      if (typeof next !== "object" || next === null) bad(`${k} is a value, not a table`);
      t = next;
    }
    return t;
  };
  for (;;) {
    skip();
    if (i >= s.length) return root;
    if (s.startsWith("[[", i)) {
      i += 2;
      const path = key();
      blank();
      if (!s.startsWith("]]", i)) bad("]] is expected to close the table's name");
      i += 2;
      const parent = walk(path.slice(0, -1));
      const name = path[path.length - 1];
      if (parent[name] === undefined) parent[name] = [];
      const list = parent[name];
      if (!Array.isArray(list)) bad(`${path.join(".")} isn't a list of tables`);
      here = table();
      list.push(here);
      defined.add(here);
    } else if (s[i] === "[") {
      i++;
      const path = key();
      blank();
      if (s[i] !== "]") bad("] is expected to close the table's name");
      i++;
      here = walk(path);
      if (defined.has(here)) bad(`[${path.join(".")}] is there twice`);
      defined.add(here);
    } else {
      const path = key();
      blank();
      if (s[i] !== "=") bad("= is expected after a key");
      i++;
      blank();
      set(here, path, value());
    }
    eol();
  }
}

/** A string with each unpaired surrogate (which TOML can't hold) made U+FFFD. */
const wellFormed = (v) =>
  v.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd");

const SHORT = { "\\": "\\\\", '"': '\\"', "\b": "\\b", "\t": "\\t", "\n": "\\n", "\f": "\\f", "\r": "\\r" };
const quote = (v) =>
  `"${wellFormed(v)
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this escapes
    .replace(/[\\"\x00-\x1f\x7f]/g, (c) => SHORT[c] ?? `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}"`;
/** A field's value as TOML: text, a number, true or false, or a list of them. */
const written = (v) =>
  Array.isArray(v) ? `[${v.map(written).join(", ")}]` : typeof v === "string" ? quote(v) : String(v);
