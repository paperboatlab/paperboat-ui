// What a writer leaves out of a container (paperboat docs/pbr/container.md 5.6): what looks like a key, a token or a
// password. The rules of paperboat's C++ library (src/pbr/secrets.cpp), step for step. They count in UTF-8 bytes, so a
// text is gone through as one: a character for each of its bytes (`bytesOf`).
import type { TomlTable, TomlValue } from "./manifest.ts";

const REMOVED = "[removed]";

// A token by the prefix its maker gives it, at least so many characters after it, and what ends it: `plain` is letters
// and digits only, so that a long name (hf_..._..., npm_config_...) is not one
const plain = /[^A-Za-z0-9]/g;
const token = /[^A-Za-z0-9_-]/g;
const jwt = /[^A-Za-z0-9_.-]/g;
const TOKENS: readonly (readonly [prefix: string, least: number, end: RegExp])[] = [
  ["ghp_", 20, plain],
  ["gho_", 20, plain],
  ["ghu_", 20, plain],
  ["ghs_", 20, plain],
  ["ghr_", 20, plain],
  ["github_pat_", 22, token],
  ["glpat-", 20, token],
  ["sk-", 20, token],
  ["sk_live_", 16, plain],
  ["rk_live_", 16, plain],
  ["xoxb-", 10, token],
  ["xoxp-", 10, token],
  ["xoxa-", 10, token],
  ["xoxr-", 10, token],
  ["xoxs-", 10, token],
  ["AKIA", 16, token],
  ["ASIA", 16, token],
  ["AIza", 35, token],
  ["hf_", 30, plain],
  ["npm_", 36, plain],
  ["pypi-AgE", 40, token],
  ["eyJ", 30, jwt], // a JSON web token: three parts with a dot between
];

/** The names whose value is a secret. A password of any length; the others from 8 characters, as "token=3" is a count. */
const NAMES: readonly (readonly [name: string, least: number])[] = [
  ["password", 1],
  ["passwd", 1],
  ["secret", 8],
  ["token", 8],
  ["api_key", 8],
  ["apikey", 8],
];

/** A value removed for its name is followed when it has this many bytes, a letter and a digit among them. */
const FOLLOWED = 8;
/** The keys of a JSON text whose strings name things, and the keys of a manifest whose strings a followed value is taken
 * out of: the rest of a manifest names things. */
const NAMES_THINGS = new Set(
  "app created format from hash id ids kind name part path sha256 table to type unit version wall".split(" "),
);
const MANIFEST_TEXTS = new Set(["description", "note", "summary", "title", "value"]);

/** A JSON text nested deeper is gone through as any other text, and so is one in a string of one in a string … so many times. */
const JSON_DEPTH = 200;
const JSON_IN_JSON = 8;

/** A program's text, by its path; and how a value begins there that stands for another: "password={pw}", "$PW", "%s". */
const PROGRAM = /\.(c|cc|cpp|h|hpp|jl|js|lua|m|mjs|mo|py|r|rs|ts)$/;
const STANDS_FOR_ANOTHER = "{$%";

const utf8 = new TextEncoder();
const ascii = /^[\0-\x7f]*$/;

/** A text as its UTF-8 bytes, a character each. */
function bytesOf(data: string | Uint8Array): string {
  if (typeof data === "string" && ascii.test(data)) return data;
  const bytes = typeof data === "string" ? utf8.encode(data) : data;
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
}
const textOf = (bytes: string): string =>
  ascii.test(bytes) ? bytes : new TextDecoder().decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)));

/** Where the first of `end` stands at or after `at`, the text's end when there is none. */
function until(end: RegExp, text: string, at: number): number {
  end.lastIndex = at;
  return end.exec(text)?.index ?? text.length;
}

/** A text with some of it replaced, the pieces given in their order. */
class Cuts {
  readonly #text: string;
  #out = "";
  #done = 0;
  n = 0;
  constructor(text: string) {
    this.#text = text;
  }
  cut(from: number, to: number, by = REMOVED) {
    this.#out += this.#text.slice(this.#done, from) + by;
    this.#done = to;
    this.n++;
  }
  get text(): string {
    return this.n ? this.#out + this.#text.slice(this.#done) : this.#text;
  }
}

/** A line of a private key's body, or of its headers. */
function isKeyLine(line: string): boolean {
  const body = line.replace(/^[ \t\r]+/, "").replace(/[ \t\r]+$/, "");
  if (body.startsWith("Proc-Type:") || body.startsWith("DEK-Info:")) return true;
  return body !== "" && !/[^A-Za-z0-9+/=]/.test(body) && (body.length >= 16 || body.endsWith("="));
}

/** The end of the -----END …----- at or after `at`; -1 when there is none. */
function endOfKey(text: string, at: number): number {
  const last = text.indexOf("-----END ", at);
  if (last < 0) return -1;
  const dashes = text.indexOf("-----", last + 9);
  return dashes < 0 ? text.length : dashes + 5;
}

type Went = { text: string; n: number };

/** Whether a setting of this name is a secret, all of it. */
export function namesSecret(name: string): boolean {
  const low = name.toLowerCase();
  return NAMES.some(([secret]) => low.endsWith(secret));
}

/** The name a parameter's row goes by: its own, or a part of its path that says it is a secret. */
export function secretBy(name: string, path?: string | null): string {
  if (!path || namesSecret(name)) return name;
  return path.split(".").find(namesSecret) ?? name;
}

/** The values a writer removed for their names, which it takes out of what comes after them (container.md 5.6). */
export class Followed {
  /** By their first bytes, each value's bytes a character each. */
  readonly #byStart = new Map<string, Set<string>>();
  count = 0;

  note(value: string) {
    this.noteBytes(bytesOf(value));
  }

  /** `note` of a value whose bytes are a character each already. */
  noteBytes(value: string) {
    if (value.length < FOLLOWED || !/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return;
    const start = value.slice(0, FOLLOWED);
    const values = this.#byStart.get(start) ?? new Set<string>();
    this.#byStart.set(start, values);
    if (values.has(value)) return;
    values.add(value);
    this.count++;
  }

  /** `text`, its bytes a character each, with [removed] for each followed value, the longest where more than one
   * begins; and how many there were. */
  take(text: string): { text: string; n: number } {
    const cuts = new Cuts(text);
    if (this.#byStart.size <= 16 && ![...this.#byStart.keys()].some((start) => text.includes(start))) return cuts;
    for (let at = 0; at + FOLLOWED <= text.length; ) {
      let length = 0;
      for (const v of this.#byStart.get(text.slice(at, at + FOLLOWED)) ?? [])
        if (v.length > length && text.startsWith(v, at)) length = v.length;
      if (length) cuts.cut(at, at + length);
      at += length || 1;
    }
    return cuts;
  }
}

/** Private key blocks. `open` says one has begun and not ended, over the lines of a log. */
function withoutKeys(text: string, open: boolean): Went & { open: boolean } {
  const cuts = new Cuts(text);
  let n = 0;
  let at = 0;
  if (open) {
    at = endOfKey(text, 0);
    if (at < 0) return { text: isKeyLine(text) ? REMOVED : text, n: 0, open };
    cuts.cut(0, at); // the end of one that began before: it was counted there
    open = false;
  }
  for (let begins = text.indexOf("-----BEGIN ", at); begins >= 0; begins = text.indexOf("-----BEGIN ", at)) {
    const dashes = text.indexOf("-----", begins + 11);
    if (dashes < 0 || !text.slice(begins, dashes).includes("PRIVATE KEY")) {
      at = begins + 11;
      continue;
    }
    at = endOfKey(text, dashes + 5);
    open = at < 0;
    if (open) at = text.length;
    cuts.cut(begins, at);
    n++;
  }
  return { text: cuts.text, n, open };
}

const hostEnd = /[/ \t\r\n"']/g;
/** The password of a URL (scheme://user:password@host). */
function withoutUrlPasswords(text: string, program = false): Went {
  const cuts = new Cuts(text);
  for (let at = text.indexOf("://"); at >= 0; at = text.indexOf("://", at + 3)) {
    const user = text.slice(at + 3, until(hostEnd, text, at + 3));
    const host = user.lastIndexOf("@");
    const colon = user.indexOf(":");
    if (colon < 0 || colon + 1 >= host || user.startsWith(REMOVED, colon + 1)) continue;
    if (program && STANDS_FOR_ANOTHER.includes(user[colon + 1])) continue;
    cuts.cut(at + 4 + colon, at + 3 + host);
  }
  return cuts;
}

const bearerEnd = /[^A-Za-z0-9_.=+/~-]/g;
function withoutBearers(text: string): Went {
  const cuts = new Cuts(text);
  const low = text.toLowerCase();
  for (let at = low.indexOf("bearer "); at >= 0; ) {
    const value = at + 7;
    const end = until(bearerEnd, text, value);
    if (end - value >= 16) cuts.cut(value, end);
    at = low.indexOf("bearer ", end - value >= 16 ? end : value);
  }
  return cuts;
}

function withoutTokens(text: string): Went {
  let n = 0;
  for (const [prefix, least, ends] of TOKENS) {
    const cuts = new Cuts(text);
    let next = 0;
    for (let at = text.indexOf(prefix); at >= 0; at = text.indexOf(prefix, next)) {
      next = at + 1;
      if (at > 0 && /[A-Za-z0-9]/.test(text[at - 1])) continue;
      const end = until(ends, text, at + prefix.length);
      if (end - at - prefix.length < least) continue;
      const rest = text.slice(at + prefix.length, end);
      if (prefix === "eyJ" && rest.split(".").length !== 3) continue;
      // AWS's ids are capitals and digits; "sk-" also begins words and CSS classes: a key has both of these
      if ((prefix === "AKIA" || prefix === "ASIA") && /[^A-Z0-9]/.test(rest)) continue;
      if (prefix === "sk-" && !(/[0-9]/.test(rest) && /[A-Z]/.test(rest))) continue;
      cuts.cut(at, end);
      next = end;
    }
    text = cuts.text;
    n += cuts.n;
  }
  return { text, n };
}

const notSpace = /[^ ]/g;
const valueEnd = /[ \t\r\n&;,)\]}<>"']/g;
/** name=value, quoted or not (PGPASSWORD=…, client_secret="…"): the value of the name that ends at `at`, as where it is
 * and the quote before it, or null. */
function valueAfter(text: string, at: number, least: number): { from: number; to: number; quote: string } | null {
  const sign = until(notSpace, text, at);
  if (text[sign] !== "=" || text[sign + 1] === "=") return null;
  let from = until(notSpace, text, sign + 1);
  const quote = text[from] === '"' || text[from] === "'" ? text[from] : "";
  if (quote) from++;
  const closes = quote ? text.indexOf(quote, from) : until(valueEnd, text, from);
  const to = closes < 0 ? text.length : closes;
  return to - from >= least && !text.startsWith(REMOVED, from) ? { from, to, quote } : null;
}

function withoutAssigned(text: string): Went {
  let n = 0;
  for (const [name, least] of NAMES) {
    const cuts = new Cuts(text);
    const low = text.toLowerCase();
    for (let at = low.indexOf(name); at >= 0; at = low.indexOf(name, at)) {
      at += name.length;
      const value = valueAfter(text, at, least);
      if (!value) continue;
      cuts.cut(value.from, value.to);
      at = value.to;
    }
    text = cuts.text;
    n += cuts.n;
  }
  return { text, n };
}

// ---- a JSON text ----

type JsonText = { from: number; to: number; text: string }; // a string of it, and where it stands
type JsonValue = JsonText | JsonValue[] | { entries: [JsonText, JsonValue][] } | null; // null: any other value
const NOT_JSON = new Error("not JSON");
const wordEnd = /[^A-Za-z0-9.+-]/g;
const notBlank = /[^ \t\r\n]/g;
const ESCAPES: Record<string, string> = {
  '"': '"',
  "\\": "\\",
  "/": "/",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
};

/** A JSON text's tables and lists with its strings, each where it stands; throws NOT_JSON for another text. */
class JsonReader {
  readonly #text: string;
  #at: number;
  constructor(text: string, at: number) {
    this.#text = text;
    this.#at = at;
  }
  get ended(): boolean {
    return this.#at === this.#text.length;
  }
  #takes(c: string): boolean {
    if (this.#text[this.#at] !== c) return false;
    this.#at = until(notBlank, this.#text, this.#at + 1);
    return true;
  }
  #expect(c: string) {
    if (!this.#takes(c)) throw NOT_JSON;
  }
  value(deep = 0): JsonValue {
    const c = this.#text[this.#at];
    if (c === '"') return this.#string();
    if ((c === "{" || c === "[") && deep === JSON_DEPTH) throw NOT_JSON;
    if (this.#takes("{")) {
      const entries: [JsonText, JsonValue][] = [];
      if (this.#takes("}")) return { entries };
      do {
        const key = this.#string();
        this.#expect(":");
        entries.push([key, this.value(deep + 1)]);
      } while (this.#takes(","));
      this.#expect("}");
      return { entries };
    }
    if (this.#takes("[")) {
      const list: JsonValue[] = [];
      if (this.#takes("]")) return list;
      do list.push(this.value(deep + 1));
      while (this.#takes(","));
      this.#expect("]");
      return list;
    }
    const end = until(wordEnd, this.#text, this.#at);
    const word = this.#text.slice(this.#at, end);
    const number = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/.test(word) && Number.isFinite(Number(word));
    if (!number && word !== "true" && word !== "false" && word !== "null") throw NOT_JSON;
    this.#at = until(notBlank, this.#text, end);
    return null;
  }
  #unit(at: number): number {
    const hex = this.#text.slice(at, at + 4);
    if (!/^[0-9A-Fa-f]{4}$/.test(hex)) throw NOT_JSON;
    return Number.parseInt(hex, 16);
  }
  #string(): JsonText {
    const from = this.#at;
    if (this.#text[from] !== '"') throw NOT_JSON;
    let out = "";
    let at = from + 1;
    while (true) {
      const stop = until(stringStop, this.#text, at);
      out += this.#text.slice(at, stop);
      const c = this.#text[stop];
      at = stop + 1;
      if (c === '"') break;
      if (c !== "\\") throw NOT_JSON; // a control character, or the end
      const e = this.#text[at++];
      if (e !== "u") {
        if (e === undefined || !(e in ESCAPES)) throw NOT_JSON;
        out += ESCAPES[e];
        continue;
      }
      let code = this.#unit(at);
      at += 4;
      if (code >= 0xdc00 && code < 0xe000) throw NOT_JSON;
      if (code >= 0xd800 && code < 0xdc00) {
        const low = this.#text.startsWith("\\u", at) ? this.#unit(at + 2) : 0;
        if (low < 0xdc00 || low >= 0xe000) throw NOT_JSON;
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        at += 6;
      }
      out += bytesOf(String.fromCodePoint(code));
    }
    this.#at = until(notBlank, this.#text, at);
    return { from, to: at, text: out };
  }
}
// biome-ignore lint/suspicious/noControlCharactersInRegex: JSON's strings have none
const stringStop = /["\\\0-\x1f]/g;

const isJsonText = (v: JsonValue): v is JsonText => v !== null && "text" in v;

/** Each string in its order. Its name is its key's, or for a `value` what the `name`, `key` or `id` beside it says, else
 * its table's own; a key is a text with no name. `follow`: whether a followed value is taken out of it, which it isn't
 * of a key, nor of what names a thing. */
function eachString(
  value: JsonValue,
  name: string,
  follow: boolean,
  f: (s: JsonText, name: string, follow: boolean) => void,
): void {
  if (value === null) return;
  if (Array.isArray(value)) {
    for (const v of value) eachString(v, name, follow, f);
  } else if (isJsonText(value)) f(value, name, follow);
  else {
    let own = name;
    for (const said of ["id", "key", "name"])
      own =
        value.entries
          .map(([k, v]) => (k.text === said && v && isJsonText(v) ? v.text : null))
          .find((v) => v !== null) ?? own;
    for (const [key, v] of value.entries) {
      f(key, "", false);
      eachString(v, key.text === "value" ? own : key.text, !NAMES_THINGS.has(key.text), f);
    }
  }
}

/** A JSON table or list, each string of it as a setting; null for any other text. The rest stays as it is spelt. */
function withoutJson(text: string, depth: number, followed?: Followed): Went | null {
  const at = until(notBlank, text, 0);
  if ((text[at] !== "{" && text[at] !== "[") || depth === JSON_IN_JSON) return null;
  const reader = new JsonReader(text, at);
  let value: JsonValue;
  try {
    value = reader.value();
  } catch (e) {
    if (e === NOT_JSON) return null;
    throw e;
  }
  if (!reader.ended) return null;
  const cuts = new Cuts(text);
  let n = 0;
  eachString(value, "", true, (s, name, follow) => {
    const said = withoutValue(s.text, name, depth + 1, followed, follow);
    if (said.n) cuts.cut(s.from, s.to, JSON.stringify(said.text));
    n += said.n;
  });
  return { text: cuts.text, n };
}

function withoutAny(
  text: string,
  open: boolean,
  depth: number,
  followed?: Followed,
  follow = true,
): Went & { open: boolean } {
  const json = open ? null : withoutJson(text, depth, followed);
  if (json) return { ...json, open: false };
  const keys = withoutKeys(text, open);
  let n = keys.n;
  text = keys.text;
  for (const step of [withoutUrlPasswords, withoutBearers, withoutTokens, withoutAssigned]) {
    const went = step(text);
    text = went.text;
    n += went.n;
  }
  if (followed && follow) {
    const went = followed.take(text); // last: what a pattern finds is longer
    text = went.text;
    n += went.n;
  }
  return { text, n, open: keys.open };
}

function withoutValue(value: string, name: string, depth: number, followed?: Followed, follow = true): Went {
  if (!namesSecret(name)) return withoutAny(value, false, depth, followed, follow);
  if (value === "" || value === REMOVED) return { text: value, n: 0 };
  followed?.noteBytes(value);
  return { text: REMOVED, n: 1 };
}

/** A text with `[removed]` for each secret, how many there were, and whether a private key goes on in the next line
 * (`open`: one does from the line before). `followed`: a writer's followed values. */
export function removeSecrets(
  text: string,
  open = false,
  followed?: Followed,
): { text: string; n: number; open: boolean } {
  const went = withoutAny(bytesOf(text), open, 0, followed);
  return { ...went, text: went.n || open ? textOf(went.text) : text };
}

/** A setting's value, all of it removed when its name says that it is a secret. `followed`: a writer's followed values;
 * `follow`: whether they are taken out of this text (a manifest's keys say which of its texts). */
export function removeSecretValue(
  value: string,
  name = "",
  followed?: Followed,
  follow = true,
): { text: string; n: number } {
  const { text, n } = withoutValue(bytesOf(value), bytesOf(name), 0, followed, follow);
  return { text: n ? textOf(text) : value, n };
}

/** A manifest with every text in it a setting, as a copy, and how many secrets there were. */
export function removeManifestSecrets(manifest: TomlTable, followed?: Followed): { manifest: TomlTable; n: number } {
  let n = 0;
  const went = (value: TomlValue, name: string, follow: boolean): TomlValue => {
    if (typeof value === "string") {
      const said = removeSecretValue(value, name, followed, follow);
      n += said.n;
      return said.text;
    }
    if (Array.isArray(value)) return value.map((v) => went(v, name, follow));
    if (typeof value !== "object" || value instanceof Date) return value;
    const own = [value.name, value.key, value.id].find((v) => typeof v === "string") ?? name;
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        key,
        went(v, key === "value" ? (own as string) : key, MANIFEST_TEXTS.has(key)),
      ]),
    );
  };
  return { manifest: went(manifest, "", true) as TomlTable, n };
}

// ---- a source ----

/** A value written out: in quotes, a number, or in a text that is in quotes. password = readline() and password=pw are
 * none. */
function assignsSecret(text: string): boolean {
  const low = text.toLowerCase();
  for (const [name, least] of NAMES) {
    let seen = 0;
    let around = ""; // the quote that is open at `seen` on its line
    for (let at = low.indexOf(name); at >= 0; at = low.indexOf(name, at)) {
      for (; seen < at; seen++) {
        const c = text[seen];
        if (c === "\n") around = "";
        else if (around && c === "\\") seen++;
        else if (around) around = c === around ? "" : around;
        else if (c === '"' || c === "'" || c === "`") around = c;
      }
      at += name.length;
      const value = valueAfter(text, at, least);
      if (!value) continue;
      const first = text[value.from] ?? "";
      if (first && STANDS_FOR_ANOTHER.includes(first)) continue;
      if (around && value.quote === around) continue; // "password=" + pw
      if (value.quote || around || /[0-9]/.test(first)) return true;
    }
  }
  return false;
}

/** Whether a source's text holds a secret; in a program, one that is written out; or a followed value. */
export function holdsSecret(data: string | Uint8Array, path: string, followed?: Followed): boolean {
  const text = bytesOf(data);
  const found = PROGRAM.test(path.toLowerCase())
    ? withoutKeys(text, false).n > 0 ||
      withoutUrlPasswords(text, true).n > 0 ||
      withoutBearers(text).n > 0 ||
      withoutTokens(text).n > 0 ||
      assignsSecret(text)
    : withoutAny(text, false, 0, followed).n > 0; // what a JSON text names is followed from here on
  return found || (followed?.take(text).n ?? 0) > 0; // anywhere in it, a name's place too
}
