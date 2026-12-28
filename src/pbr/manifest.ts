// manifest.toml, the container's manifest (paperboat docs/pbr/container.md 2): read as any TOML by smol-toml, and
// written by its own canonical writer (2.7), so two writers given the same manifest write the same bytes and a rewrite
// gives back every key it doesn't know as the same text. A kind gives the order of its own section as a layout.
import { parse, TomlDate } from "smol-toml";
import { PbrError } from "./error.ts";
import { formatDouble } from "./numbers.ts";

/** A manifest value as read and written: an integer is a `bigint`, a double a `number` (so `1` and `1.0` stay apart),
 * a date and time a `Date`. */
export type TomlValue = string | number | bigint | boolean | Date | TomlValue[] | TomlTable;
export type TomlTable = { [key: string]: TomlValue };

/** How a section is written: its known keys in order (the rest follow in the order given), the layout of a key's
 * table or of each table in its array, the keys written inline where a header would go, the keys whose numbers are
 * integers or doubles whichever way they were given, and the key an array of tables is sorted by. */
export type ManifestLayout = {
  keys?: readonly string[];
  sub?: Readonly<Record<string, ManifestLayout>>;
  inline?: readonly string[];
  integers?: readonly string[];
  doubles?: readonly string[];
  sortBy?: string;
};

/** The container's own sections (container.md 2). A kind's section is laid out by the kind's layout. */
export const CONTAINER_LAYOUT: ManifestLayout = {
  keys: [
    "format",
    "kind",
    "version",
    "kind_version",
    "state",
    "created",
    "title",
    "description",
    "origin",
    "environment",
    "source",
    "component",
    "seed",
    "part",
    "edit",
  ],
  sub: {
    origin: { keys: ["app", "app_version", "engine_version", "paperboat_version", "saved"] },
    environment: { keys: ["os", "os_version", "arch", "cpu", "cores"], integers: ["cores"] },
    source: { keys: ["path", "role", "sha256", "bytes", "copied"], integers: ["bytes"] },
    component: { keys: ["kind", "name", "version", "sha256"] },
    seed: { keys: ["path", "value"], integers: ["value"] },
    part: {
      keys: ["path", "type", "bytes", "sha256", "role", "columns"],
      integers: ["bytes"],
      sortBy: "path",
      sub: { columns: { keys: ["id", "unit", "display_unit", "type"] } },
    },
    // the edit marks (container 1.1, container.md 2.8): written back as they were read
    edit: {
      // biome-ignore format: in the spec's order
      keys: ["at", "app", "app_version", "via", "by", "account", "what", "summary", "note", "undoes", "from", "parts",
        "before", "after", "spans", "undo"],
      integers: ["undoes"],
      sub: { from: { keys: ["path", "manifest"] }, spans: { keys: ["table", "from", "to"], doubles: ["from", "to"] } },
    },
  },
};

/** The manifest's largest size (container.md 1.5). */
export const MANIFEST_MAX = 16 * 1024 * 1024;

/** A manifest's text as values: integers as `bigint`, doubles as `number`. Throws a `PbrError` for invalid TOML, and
 * for the forms only TOML 1.1 has. */
export function readManifest(text: string): TomlTable {
  let read: TomlTable;
  try {
    read = parse(text, { integersAsBigInt: true }) as TomlTable;
  } catch (e) {
    throw new PbrError("manifest", `manifest.toml is not valid TOML: ${(e as Error).message.split("\n")[0]}`);
  }
  refuseToml11(text);
  return read;
}

const isDigit = (c: string | undefined) => c !== undefined && c >= "0" && c <= "9";

/** A manifest is TOML 1.0 (container.md 2). The parser reads 1.1 too, so what it read is looked over for the four forms
 * only 1.1 has: a line break or a trailing comma in an inline table, a time without seconds, and the `\e` and `\x`
 * escapes. The text is valid TOML by now, so a token's first characters tell it. */
function refuseToml11(t: string) {
  const open: string[] = []; // the brackets it is inside: "[" an array or a header, "{" an inline table
  let line = 1;
  const refuse = (what: string) => {
    throw new PbrError("not-container", `${what} on line ${line}: TOML 1.1, and a manifest is TOML 1.0`);
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === "\n") {
      if (open.at(-1) === "{") refuse("a line break in an inline table");
      line++;
    } else if (c === "#") {
      while (i + 1 < t.length && t[i + 1] !== "\n") i++;
    } else if (c === '"' || c === "'") {
      const triple = c.repeat(3);
      const multi = t.startsWith(triple, i);
      for (i += multi ? 3 : 1; i < t.length; i++) {
        if (t[i] === "\n") line++;
        if (c === '"' && t[i] === "\\") {
          if (t[i + 1] === "e" || t[i + 1] === "x") refuse(`the escape \\${t[i + 1]}`);
          if (t[i + 1] === "\n") line++;
          i++;
        } else if (t[i] === c && (!multi || t.startsWith(triple, i))) {
          if (multi) for (i += 2; t[i + 1] === c; ) i++; // up to two quotes may end the string's text
          break;
        }
      }
    } else if (c === "[" || c === "{") open.push(c);
    else if (c === "]" || c === "}") open.pop();
    else if (c === "," && open.at(-1) === "{") {
      let j = i + 1;
      while (t[j] === " " || t[j] === "\t") j++;
      if (t[j] === "}") refuse("a trailing comma in an inline table");
    } else if (isDigit(c) && isDigit(t[i + 1]) && t[i + 2] === ":" && isDigit(t[i + 3]) && isDigit(t[i + 4])) {
      // hh:mm starts a time unless it is an offset's (+01:00) or a time's minutes and seconds
      const before = i ? t[i - 1] : " ";
      if (before !== "+" && before !== "-" && before !== ":" && !isDigit(before) && t[i + 5] !== ":")
        refuse("a time without seconds");
      i += 4;
    }
  }
}

const utf8 = new TextEncoder();

/** Two strings in the order of their UTF-8 bytes (the order of `[[part]]` and of a zip's entries). */
export function byUtf8(a: string, b: string): number {
  const x = utf8.encode(a);
  const y = utf8.encode(b);
  for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

const isTable = (v: unknown): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
const isTables = (v: unknown): v is TomlTable[] => Array.isArray(v) && v.length > 0 && v.every(isTable);

const BARE = /^[A-Za-z0-9_-]+$/;
const ESCAPES: Record<string, string> = { "\b": "\\b", "\t": "\\t", "\n": "\\n", "\f": "\\f", "\r": "\\r" };

/** A basic string on one line: `"` and `\` escaped, every control character escaped. */
export function tomlString(s: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters are what it escapes
  const body = s.replace(/["\\\u0000-\u001f\u007f]/g, (c) => {
    if (c === '"' || c === "\\") return `\\${c}`;
    return ESCAPES[c] ?? `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`;
  });
  return `"${body}"`;
}

const tomlKey = (k: string) => (BARE.test(k) ? k : tomlString(k));

/** A double as the manifest writes it: the canonical spelling, `.0` on a whole one, `nan`, `inf`, `-inf`. */
export function tomlDouble(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (x === Infinity) return "inf";
  if (x === -Infinity) return "-inf";
  const s = formatDouble(x);
  return s.includes(".") || s.includes("e") ? s : `${s}.0`;
}

/** A date and time as RFC 3339 with `Z` (whole seconds without a fraction); a local date or time as it was read. */
export function tomlDate(d: Date): string {
  if (d instanceof TomlDate && d.isLocal()) return d.toISOString();
  return new Date(d.getTime()).toISOString().replace(".000Z", "Z");
}

type How = "integer" | "double" | undefined;

function value(v: TomlValue, layout: ManifestLayout | undefined, how: How): string {
  if (typeof v === "string") return tomlString(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "bigint") return how === "double" ? tomlDouble(Number(v)) : v.toString();
  if (typeof v === "number") {
    if (how === "integer" && Number.isSafeInteger(v)) return BigInt(v).toString();
    return tomlDouble(v);
  }
  if (v instanceof Date) return tomlDate(v);
  if (Array.isArray(v)) return v.length ? `[${v.map((x) => value(x, layout, how)).join(", ")}]` : "[]";
  const lines = entries(v, layout).map(
    ([k, x]) => `${tomlKey(k)} = ${value(x, layout?.sub?.[k], howOf(layout, k) ?? how)}`,
  );
  return lines.length ? `{ ${lines.join(", ")} }` : "{}";
}

const howOf = (layout: ManifestLayout | undefined, k: string): How =>
  layout?.integers?.includes(k) ? "integer" : layout?.doubles?.includes(k) ? "double" : undefined;

/** A table's entries: the layout's keys in its order, then the rest in the order given; undefined values left out. */
function entries(t: TomlTable, layout: ManifestLayout | undefined): [string, TomlValue][] {
  const known = layout?.keys ?? [];
  const out: [string, TomlValue][] = [];
  for (const k of known) if (Object.hasOwn(t, k) && t[k] !== undefined) out.push([k, t[k]]);
  for (const k of Object.keys(t)) if (!known.includes(k) && t[k] !== undefined) out.push([k, t[k]]);
  return out;
}

/** A manifest's canonical text (container.md 2.7). `kindLayout` lays out the section named by the manifest's `kind`;
 * without it, that section's keys follow the order given. */
export function writeManifest(manifest: TomlTable, kindLayout?: ManifestLayout): string {
  const kind = typeof manifest.kind === "string" ? manifest.kind : undefined;
  const top: ManifestLayout =
    kind && kindLayout
      ? { ...CONTAINER_LAYOUT, sub: { ...CONTAINER_LAYOUT.sub, [kind]: kindLayout } }
      : CONTAINER_LAYOUT;
  const out: string[] = [];
  const all = entries(manifest, top);
  const lines = all.filter(([, v]) => !isTable(v) && !isTables(v));
  for (const [k, v] of lines) out.push(`${tomlKey(k)} = ${value(v, top.sub?.[k], howOf(top, k))}`);
  // the tables: the container's in their order, then the kind's section, the unknown ones, and the extensions last
  const tables = all.filter(([, v]) => isTable(v) || isTables(v));
  const rank = (k: string) => ((top.keys ?? []).includes(k) ? 0 : k === kind ? 1 : k === "extensions" ? 3 : 2);
  const ordered = tables.map((e, i) => [e, i] as const).sort((a, b) => rank(a[0][0]) - rank(b[0][0]) || a[1] - b[1]);
  for (const [[k, v]] of ordered) section(out, [k], v as TomlTable | TomlTable[], top.sub?.[k], 1);
  if (out[0] === "") out.shift();
  return `${out.join("\n")}\n`;
}

/** A table or an array of tables with its header (`depth` 1 at the top level, 2 directly inside one). */
function section(
  out: string[],
  path: string[],
  v: TomlTable | TomlTable[],
  layout: ManifestLayout | undefined,
  depth: number,
) {
  const name = path.map(tomlKey).join(".");
  if (Array.isArray(v)) {
    const by = layout?.sortBy;
    const items = by ? [...v].sort((a, b) => byUtf8(String(a[by] ?? ""), String(b[by] ?? ""))) : v;
    for (const item of items) {
      out.push("", `[[${name}]]`);
      for (const [k, x] of entries(item, layout))
        out.push(`${tomlKey(k)} = ${value(x, layout?.sub?.[k], howOf(layout, k))}`);
    }
    return;
  }
  const all = entries(v, layout);
  const headed = ([k, x]: [string, TomlValue]) =>
    depth < 2 && !layout?.inline?.includes(k) && (isTable(x) || isTables(x));
  const lines = all.filter((e) => !headed(e));
  if (lines.length || !all.length) {
    out.push("", `[${name}]`);
    for (const [k, x] of lines) out.push(`${tomlKey(k)} = ${value(x, layout?.sub?.[k], howOf(layout, k))}`);
  }
  for (const [k, x] of all.filter(headed))
    section(out, [...path, k], x as TomlTable | TomlTable[], layout?.sub?.[k], depth + 1);
}
