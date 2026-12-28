import type {
  BlockDef,
  ConnectorDef,
  Connectors,
  IconDef,
  IconPort,
  ParamDef,
  ParamValue,
  PortDef,
  PortSides,
} from "./types.ts";
import { matrixLiteral, parseMatrix } from "../values/matrix.ts";
import { isRef } from "./bindings.ts";

/**
 * Why a wire may not join output `from` to input `to` (#4), or null if it may. The same
 * rule as the engine's `toolkit::wire_mismatch`, which checks again when a graph runs; the UI
 * uses it while dragging so a wire only snaps where it fits.
 *
 * A wire joins ports of one type (signal, image, points…); `any` joins anything but a step;
 * step ports only join step ports. With a unit on both ends they must agree. A `broadcast`
 * port (an elementwise block's signal port) also joins a vector port: the engine runs the
 * block element by element and checks the lengths when the graph runs.
 */
export function wireMismatch(from: PortDef, to: PortDef): string | null {
  const a = from.type ?? "signal";
  const b = to.type ?? "signal";
  // A broadcast port (an elementwise block's signal port) also takes, or gives, a vector.
  const vectorish = (p: PortDef, type: string) => type === "vector" || type === "numbers" || !!p.broadcast;
  const sameType = a === b || (vectorish(from, a) && vectorish(to, b));
  if ((a === "step") !== (b === "step")) return `joins ${aPort(a)} to ${aPort(b)}`;
  if (a !== "step" && !sameType && a !== "any" && b !== "any") return `joins ${aPort(a)} to ${aPort(b)}`;
  if (vectorish(from, a) && vectorish(to, b)) {
    const fromDimension = from.dimension ?? from.components?.length;
    const toDimension = to.dimension ?? to.components?.length;
    if (fromDimension !== undefined && toDimension !== undefined && fromDimension !== toDimension)
      return `carries a vector of ${fromDimension} values into a port expecting ${toDimension}`;
    const count = Math.max(from.components?.length ?? 0, to.components?.length ?? 0);
    for (let i = 0; i < count; i++) {
      const fromUnit = from.components?.[i]?.unit || from.unit;
      const toUnit = to.components?.[i]?.unit || to.unit;
      if (fromUnit && toUnit && fromUnit !== toUnit)
        return `carries vector component ${i} in ${fromUnit} into a port in ${toUnit}`;
    }
  } else if (from.unit && to.unit && from.unit !== to.unit) return `carries ${from.unit} into a port in ${to.unit}`;
  return null;
}

/** "a signal port", "an image port", "a port of any type". */
const aPort = (t: string) => (t === "any" ? "a port of any type" : `${/^[aeiou]/.test(t) ? "an" : "a"} ${t} port`);

/** A port's name with its unit, for labels and titles: "force (N)". */
export const portLabel = (p: PortDef) => {
  const unit = p.unit ? ` (${p.unit})` : "";
  const dimension = p.dimension ?? p.components?.length;
  const size = (p.type === "vector" || p.type === "numbers") && dimension !== undefined ? ` [${dimension}]` : "";
  return `${p.id}${unit}${size}`;
};

/** A vector port's generic shape and components, for a hover title. */
export function portHint(p: PortDef): string | undefined {
  if (p.type !== "vector" && p.type !== "numbers") return p.unit ? `Unit: ${p.unit}` : undefined;
  const dimension = p.dimension ?? p.components?.length;
  const names = p.components?.map((c) => `${c.id}${c.unit ? ` (${c.unit})` : ""}`).join(", ");
  return `Ordered numeric vector${dimension === undefined ? " (dynamic length)" : ` (${dimension} values)`}${names ? `: ${names}` : p.unit ? `; unit: ${p.unit}` : ""}`;
}

/** A side of a block a port can sit on. */
import type { Side } from "./wireRouting.ts";
export type { Side };
export const SIDES: readonly Side[] = ["left", "right", "top", "bottom"];
export type { PortSides };
/** A port as placed on a block: an input (`in`) or an output (`out`). */
export type Placed = { port: PortDef; dir: "in" | "out" };

/**
 * A block's ports by side, in order. Ports listed in `sides` go where it says; the rest
 * keep the default place after them: inputs on the left, outputs on the right. An id that
 * names no port is skipped, so a layout survives its block type losing a port.
 */
export function placePorts(def: BlockDef, sides: PortSides | undefined): Record<Side, Placed[]> {
  const all: Placed[] = [
    ...def.inputs.map((port) => ({ port, dir: "in" as const })),
    ...def.outputs.map((port) => ({ port, dir: "out" as const })),
  ];
  const out: Record<Side, Placed[]> = { left: [], right: [], top: [], bottom: [] };
  const placed = new Set<Placed>();
  for (const side of SIDES)
    for (const id of sides?.[side] ?? [])
      for (const e of all)
        if (e.port.id === id && !placed.has(e)) {
          out[side].push(e);
          placed.add(e);
        }
  for (const e of all) if (!placed.has(e)) out[e.dir === "in" ? "left" : "right"].push(e);
  return out;
}

/**
 * Ports on a side sit 16px apart, on the canvas grid, whatever their number: a side is as long
 * as its ports need (`16n + 8`), at least `min`. A plate and a card share it, so unfolding a block
 * never moves a port along its side. Lengths are inside the border.
 */
export const PORT_PITCH = 16;
export const sideLength = (n: number, min: number) => Math.max(min, PORT_PITCH * n + 8);
/** Where the `i`th of `n` ports sits along a side `length` long: centred on it, 16px apart. */
export const portOffset = (n: number, i: number, length: number) => length / 2 + (i - (n - 1) / 2) * PORT_PITCH;

/**
 * The layout with port `id` moved to `side`, `index`th among the other ports there.
 * undefined when that is the default layout, so a block whose ports are all home saves no `ports`.
 */
export function movePort(
  def: BlockDef,
  sides: PortSides | undefined,
  id: string,
  side: Side,
  index: number,
): PortSides | undefined {
  const lists = without(placePorts(def, sides), id);
  lists[side].splice(Math.max(0, Math.min(index, lists[side].length)), 0, id);
  return tidy(def, lists);
}

/** The layout with port `id` back in its default place (after the ports listed there). */
export function resetPort(def: BlockDef, sides: PortSides | undefined, id: string): PortSides | undefined {
  const lists = without(placePorts(def, sides), id);
  const rest = placePorts(def, tidy(def, lists));
  return tidy(def, without(rest, ""));
}

const without = (placed: Record<Side, Placed[]>, id: string) =>
  Object.fromEntries(SIDES.map((s) => [s, placed[s].map((e) => e.port.id).filter((x) => x !== id)])) as Record<
    Side,
    string[]
  >;

function tidy(def: BlockDef, lists: Record<Side, string[]>): PortSides | undefined {
  const home = without(placePorts(def, undefined), "");
  if (SIDES.every((s) => lists[s].join("\n") === home[s].join("\n"))) return undefined;
  return Object.fromEntries(SIDES.filter((s) => lists[s].length > 0).map((s) => [s, lists[s]]));
}

/** The signs in a `signs` param, one per input: + is 1, - (or −) is −1, else skipped; at most 26; none reads as "++". Mirrors the engine's parse_signs. */
export function parseSigns(text: ParamValue | undefined): number[] {
  const signs = [...String(text ?? "")]
    .flatMap((c) => (c === "+" ? [1] : c === "-" || c === "\u2212" ? [-1] : []))
    .slice(0, 26);
  return signs.length ? signs : [1, 1];
}

/** Scans a template string for {placeholder} tokens, skipping escaped {{ and }}, returning unique names in order. */
export function parsePlaceholders(text: ParamValue | undefined): string[] {
  const str = String(text ?? "");
  const out: string[] = [];
  const seen = new Set<string>();
  const regex = /\{\{|\}\}|\{([^}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(str)) !== null) {
    if (m[1] !== undefined) {
      const name = m[1].trim();
      if (name && !name.includes("{") && !name.includes("}") && !seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
  }
  return out;
}

/** The sign shown beside input `i` of a block whose inputs come from signs: "+" or "−"; "" for any other block. */
export function signOf(def: BlockDef, params: Record<string, ParamValue>, i: number): string {
  if (!def.ports_from || def.ports_from !== "signs") return "";
  return parseSigns(params[def.ports_from])[i] < 0 ? "\u2212" : "+";
}

const BUILTINS = new Set([
  "pi",
  "e",
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "atan2",
  "sinh",
  "cosh",
  "tanh",
  "exp",
  "log",
  "log10",
  "sqrt",
  "abs",
  "floor",
  "ceil",
  "round",
  "sign",
  "frac",
  "min",
  "max",
  "clamp",
  "mod",
  "pow",
]);

/**
 * The free variable names in an expression param (`inputs_from`), in order of first
 * appearance: identifiers other than `pi`, `e` and built-in functions, skipping numbers
 * (1.5e-3 included) and function calls (`name(`). Mirrors the engine's `Expression::free_names`.
 */
export function parseInputs(text: ParamValue | undefined): string[] {
  if (typeof text !== "string") return [];
  const out: string[] = [];
  const token = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|([A-Za-z_]\w*)(\s*\()?/g;
  for (const m of text.matchAll(token)) {
    const name = m[1];
    const call = m[2];
    if (name && !call && !BUILTINS.has(name) && !out.includes(name)) out.push(name);
  }
  return out;
}

/**
 * The names in a `names` param, split on spaces and commas ("x v theta"), as ports: only
 * identifiers, each once, at most 64. Mirrors the engine's parse_names, which also fails the
 * run on a bad list; here the bad ones are skipped so the card still draws while typing.
 */
export function parseNames(text: ParamValue | undefined, reserved: string[] = []): string[] {
  const out: string[] = [];
  for (const name of String(text ?? "").split(/[\s,]+/))
    if (/^[A-Za-z_]\w*$/.test(name) && !out.includes(name) && !reserved.includes(name) && out.length < 64)
      out.push(name);
  return out;
}

/** The elements a `series_from` param names, "a b; c d" by rows. Mirrors the engine's parse_series_columns, which
 *  also fails the run on a bad list; here the bad ones are skipped so the card still draws while typing. */
export function parseSeriesColumns(text: ParamValue | undefined): { names: string[]; rows: number } {
  const lines = String(text ?? "").split(";");
  const names: string[] = [];
  for (const line of lines) names.push(...parseNames(line, names));
  return { names, rows: names.length ? lines.length : 1 };
}

/** A series' elements as a block's outputs: a port each where its form has none, else its one output their number,
 *  vector or matrix. */
function seriesPorts(outputs: PortDef[], text: ParamValue | undefined, unitText: ParamValue | undefined): PortDef[] {
  const { names, rows } = parseSeriesColumns(text);
  const unit = String(unitText ?? "") || undefined;
  const united = <T extends object>(p: T) => (unit ? { ...p, unit } : p);
  const [first, ...rest] = outputs;
  if (!first) return (names.length ? names : ["y"]).map((id) => united({ id, type: "signal" }));
  if (rows > 1 || names.length < 2) return [united(first), ...rest];
  const components = names.map((id) => united({ id }));
  return [united({ ...first, type: "vector", dimension: names.length, components }), ...rest];
}

/** `outputs` with the first one as a list where the matrix `value` has several rows, one for each of its numbers (a
 *  block's `rows_from`). Mirrors the engine's rows_port. A param bound to a variable, or a text that isn't a matrix yet,
 *  leaves it as declared: the run says what is wrong. */
function rowsPorts(outputs: PortDef[], value: ParamValue | undefined): PortDef[] {
  const [first, ...rest] = outputs;
  const matrix = isRef(value) ? undefined : parseMatrix(matrixLiteral(value));
  if (!first || !matrix || "error" in matrix || matrix.rows < 2) return outputs;
  const { broadcast: _, ...list } = first;
  return [{ ...list, type: "numbers" }, ...rest];
}

/** `names` as the ports of one side (units by position from `units`; "-" is none), and the first vector port of the other side with one component per name. */
function namePorts(
  side: PortDef[],
  other: PortDef[],
  text: ParamValue | undefined,
  unitText: ParamValue | undefined,
): [PortDef[], PortDef[]] {
  const names = parseNames(
    text,
    other.map((p) => p.id),
  );
  const units = String(unitText ?? "")
    .split(/[\s,]+/)
    .filter(Boolean);
  const proto = side[0] ?? { id: "a" };
  const unitOf = (i: number) => (units[i] && units[i] !== "-" ? units[i] : undefined);
  const ports = names.map((id, i) => {
    const { unit: _, ...rest } = proto;
    return unitOf(i) ? { ...rest, id, unit: unitOf(i) } : { ...rest, id };
  });
  const v = other.findIndex((p) => p.type === "vector" || p.type === "numbers");
  if (v < 0) return [ports, other];
  const components = names.map((id, i) => (unitOf(i) ? { id, unit: unitOf(i) } : { id }));
  return [ports, other.map((p, i) => (i === v ? { ...p, dimension: names.length, components } : p))];
}

/**
 * `def` with the ports and the settings its switches show (a port's or a param's `if`, an icon's `wide_if`); `def`
 * itself when it has none. A switch is a boolean param, or a choice: off at its first option. A setting such a port
 * stands for (the same id: a gain by wire) isn't what runs, so the caption leaves its values out. A switch bound to a
 * variable reads as its default: the page doesn't know the variable's value here.
 */
export function shown(def: BlockDef, params: Record<string, ParamValue>): BlockDef {
  const icon = def.view?.icon;
  if (!icon?.wide_if && ![...def.inputs, ...def.outputs, ...def.params].some((p) => p.if)) return def;
  const on = (id: string) => {
    const param = def.params.find((p) => p.id === id);
    const value = (typeof params[id] === "object" ? undefined : params[id]) ?? param?.default;
    // a choice is off at its first option, as the engine reads it: by its index
    return truthy(value) && !(param?.type === "enum" && value === param.options[0]);
  };
  const there = (p: PortDef | ParamDef) => !p.if || on(p.if);
  const inputs = def.inputs.filter(there);
  const wired = inputs.some((p) => p.if && def.view?.value?.includes(`{${p.id}}`));
  return {
    ...def,
    inputs,
    outputs: def.outputs.filter(there),
    params: def.params.filter(there),
    ...(def.view && {
      view: {
        ...def.view,
        ...(wired && { value: undefined }),
        ...(icon?.wide_if && on(icon.wide_if) && { icon: { ...icon, w: 2 as const } }),
      },
    }),
  };
}

/** A block's definition as its params make it: a magic block in the form its `form` param picks, a block with `ports_from` (signs, template placeholders, multi-input count, or names), `outputs_from` (names), `series_from` (a series' columns), `rows_from` (a list for a matrix of several rows), or `inputs_from` with one input per free name in its expression; without the ports and the settings whose switch is off (`if`). */
export function inForm(def: BlockDef, params: Record<string, ParamValue>): BlockDef {
  const picked = def.forms?.find((f) => f.name === params.form);
  const form = picked ?? def.forms?.[0]; // none picked: the first, whose ports are the block's
  let out = def;
  if (form)
    out = {
      ...def,
      ...(picked && { inputs: picked.inputs, outputs: picked.outputs }),
      ...(form.params && { params: [...def.params, ...form.params] }),
      ...(form.view && { view: { ...def.view, ...form.view } }),
    };
  const param = (id: string) => params[id] ?? def.params.find((p) => p.id === id)?.default;
  if (def.outputs_from) {
    const [outputs, inputs] = namePorts(out.outputs, out.inputs, param(def.outputs_from), param("units"));
    out = { ...out, inputs, outputs };
  }
  if (def.ports_from === "names") {
    const [inputs, outputs] = namePorts(out.inputs, out.outputs, param(def.ports_from), param("units"));
    out = { ...out, inputs, outputs };
  } else if (def.ports_from) {
    // The param decides the inputs for values, each like the form's first. Beside those, the port a path comes in by (a
    // step form's `in`) stays. The engine's with_ports_from does the same.
    const first = out.inputs.find((p) => p.type !== "step");
    const path = first ? out.inputs.filter((p) => p.type === "step") : [];
    const proto = first ?? out.inputs[0] ?? { id: "a" };
    if (def.ports_from === "template") {
      const tmpl = params.template ?? def.params.find((p) => p.id === "template")?.default ?? "Hello {name}";
      const names = parsePlaceholders(tmpl);
      out = { ...out, inputs: [...path, ...names.map((name) => ({ id: name, type: "any" }))] };
    } else if (def.ports_from === "inputs" || typeof params[def.ports_from] === "number") {
      const raw = params[def.ports_from] ?? def.params?.find((p) => p.id === def.ports_from)?.default;
      const countVal = typeof raw === "number" ? Number(raw) : 2;
      const count = Math.max(1, Math.min(26, Math.floor(countVal)));
      out = {
        ...out,
        inputs: [...path, ...Array.from({ length: count }, (_, i) => ({ ...proto, id: String.fromCharCode(97 + i) }))],
      };
    } else {
      const signs = parseSigns(params[def.ports_from]);
      out = { ...out, inputs: [...path, ...signs.map((_, i) => ({ ...proto, id: String.fromCharCode(97 + i) }))] };
    }
  }
  if (def.series_from) out = { ...out, outputs: seriesPorts(out.outputs, param(def.series_from), param("unit")) };
  if (def.rows_from) out = { ...out, outputs: rowsPorts(out.outputs, param(def.rows_from)) };
  if (def.inputs_from) {
    const proto = def.inputs[0] ?? { id: "t", type: "signal" };
    out = { ...out, inputs: parseInputs(params[def.inputs_from]).map((id) => ({ ...proto, id })) };
  }
  return shown(out, params);
}

/** One end of a wire, for `connectError`: a connector port of an icon, or a legacy signal port. */
export type WireEnd = { kind: ConnectorDef["kind"]; cls: string; inside?: boolean };

/** A legacy port is a causal signal port: an output end or an input end. */
export const signalEnd = (dir: "in" | "out"): WireEnd => ({ kind: dir === "in" ? "input" : "output", cls: "signal" });

/** An icon port as a wire end, from the catalog's connector table; null when its class is unknown. */
export const iconEnd = (port: IconPort, connectors: Connectors | undefined): WireEnd | null => {
  const c = connectors?.[port.class];
  return c ? { kind: c.kind, cls: port.class } : null;
};

/** Pin, PositivePin, NegativePin are one class; Flange_a / Flange_b, HeatPort_a / _b likewise. */
const family = (c: string) => (/^(Positive|Negative)Pin$/.test(c) ? "Pin" : c.replace(/_[ab]$/, ""));

/**
 * Why a wire may not join `from` (the end the wire starts at, as a source) to `to` (§4), in
 * words, or null if it may. Acausal ends join the same connector class family only; causal ends
 * join output to input, never input to input; an inside connector of a composite connects through.
 */
export function connectError(from: WireEnd, to: WireEnd): string | null {
  const name = (e: WireEnd) =>
    e.kind === "acausal" ? `a ${e.cls}` : e.kind === "input" || e.kind === "output" ? `an ${e.kind}` : `a ${e.cls}`;
  if (from.kind === "expandable" || to.kind === "expandable") return "an expandable connector cannot be wired yet";
  if (from.kind === "acausal" || to.kind === "acausal") {
    if (from.kind !== to.kind) {
      if (from.kind === "output") return "an output joins only an input";
      if (from.kind === "input") return "an input joins only an output";
      return `${name(from)} joins only an acausal port, not ${name(to)}`;
    }
    return family(from.cls) === family(to.cls) ? null : `${name(from)} does not join ${name(to)}`;
  }
  if (from.inside || to.inside) return null;
  if (from.kind === "input" && to.kind === "input") return "an input does not join an input";
  if (from.kind === "output" && to.kind === "output") return "an output does not join an output";
  if (from.kind === "input" && to.kind === "output") return "wire from the output to the input";
  return null;
}

/** An icon port with where it sits now: `at` along its side (0..100), hidden when its `if` param is false. */
export type PlacedIconPort = { port: IconPort; at: number; hidden: boolean; count?: number };

const truthy = (v: ParamValue | undefined) => v !== undefined && v !== false && v !== 0 && v !== "" && v !== "false";

/** Whether a block's view.icon declares explicit connector ports; if absent, compact plates use signal ports. */
export const hasIconPorts = (icon: IconDef | undefined): boolean => Boolean(icon?.ports && icon.ports.length > 0);

/**
 * An icon's ports as its params make them. A port whose `if` param is false is hidden and the
 * others on its side re-spread evenly; its wires stay (drawn as missing). An `array` port is one
 * port with the count (n, from its param) as a badge: the #164 vector port, not a second kind.
 */
export function placeIconPorts(icon: IconDef, params: Record<string, ParamValue>): PlacedIconPort[] {
  const ports = icon.ports ?? [];
  const hidden = (p: IconPort) => p.if !== undefined && !truthy(params[p.if]);
  const out: PlacedIconPort[] = ports.map((port) => {
    const n = port.array === undefined ? undefined : Number(params[port.array]);
    return {
      port,
      at: port.at,
      hidden: hidden(port),
      ...(n !== undefined && Number.isFinite(n) ? { count: Math.max(0, Math.floor(n)) } : {}),
    };
  });
  for (const side of SIDES) {
    const here = out.filter((e) => e.port.side === side);
    if (!here.some((e) => e.hidden)) continue;
    const shown = here.filter((e) => !e.hidden);
    shown.forEach((e, i) => (e.at = ((i + 1) / (shown.length + 1)) * 100));
  }
  return out;
}

/** The plate's border, px: `size` (plateSize) is inside it, and a port's square sits centred on its inner edge. */
export const PLATE_BORDER = 1;

/**
 * Where an icon port's centre sits on a plate whose inside is `size` px (plateSize), from the plate's outer top-left
 * corner: on the inner edge of the plate's border at `side`, `at` percent along it. The one place a port is put:
 * CompactBlock draws its square here, and the canvas (React Flow) measures that square for the port's wires and for
 * a dragged wire's snap.
 */
export function iconPortPoint(size: { w: number; h: number }, side: Side, at: number): { x: number; y: number } {
  const b = PLATE_BORDER;
  const along = (length: number) => b + (length * at) / 100;
  return side === "left"
    ? { x: b, y: along(size.h) }
    : side === "right"
      ? { x: b + size.w, y: along(size.h) }
      : side === "top"
        ? { x: along(size.w), y: b }
        : { x: along(size.w), y: b + size.h };
}

/** A hover line for a connector port: its id, then potential / flow / stream names with units. */
export function connectorHint(id: string, c: ConnectorDef | undefined): string {
  if (!c) return id;
  const names = (l?: { id: string; unit: string }[]) => (l ?? []).map((x) => `${x.id} (${x.unit})`).join(", ");
  const parts = [
    ["potential", c.potential],
    ["flow", c.flow],
    ["stream", c.stream],
  ].flatMap(([k, l]) => (names(l as never) ? [`${k}: ${names(l as never)}`] : []));
  return [id, ...parts].join("\n");
}

/** A wire's look class from its connector: weight in tenths, `d` when dashed. Causal wires are "signal". */
export const netWireType = (c: ConnectorDef | undefined): string =>
  !c || c.kind !== "acausal" ? "signal" : `net-${Math.round(c.weight * 10)}${c.dash === "dashed" ? "d" : ""}`;
