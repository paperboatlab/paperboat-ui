// A Simplicial flow file (`name.psf`, simplicial plans/2026-11-26_12-55_psf_pst_rework.md): its shape and the check
// every app reads one with, so Simplicial opening it and Malachite drawing it in a note say the same thing about a
// damaged file. Moved from simplicial's web/src/project.ts; the shape follows its protocol schema (`StationFlow`).

/** The format this kit reads (and 0, the old full copies). A newer file is refused. */
export const FLOW_FORMAT = 1;

export type FlowType = "signal" | "step" | "state" | "model";
export type FlowFileNode = {
  id: string;
  type: string;
  params?: Record<string, unknown>;
  /** Its place on the Flow canvas. */
  pos?: [number, number];
  rotation?: 0 | 90 | 180 | 270;
  mirror?: boolean;
  commented?: boolean;
  comment_mode?: "out" | "through";
  comment?: string;
  unfolded?: boolean;
};
/** A wire, [block, port] to [block, port]. */
export type FlowFileEdge = { from: [string, string]; to: [string, string]; points?: [number, number][] };
/** visual: a frame; subsystem: a block you open; story: a subsystem run as one step of a Step flow. Nested by `parent`. */
export type FlowFileGroup = { id: string; kind: "visual" | "subsystem" | "story"; label?: string; nodes: string[]; parent?: string; collapsed?: boolean; params?: Record<string, unknown> };
export type FlowFileGraph = { flow?: FlowType; nodes: FlowFileNode[]; edges: FlowFileEdge[]; groups?: FlowFileGroup[] };
/** The station a file was made on: its name, version, the .pst's sha256 and its path relative to the file. */
export type FlowFileStation = { name: string; version?: string; sha256?: string; path?: string };
type ObjectOverride = { props?: Record<string, unknown>; links?: Record<string, string | null>; pos?: [number, number] };
/** A flow file, format 1 (what differs from its station) or 0 (`station` a name, full copies). */
export type FlowFile = {
  paperboat: number;
  station: FlowFileStation | string;
  flow: FlowFileGraph;
  overrides?: { variables?: Record<string, unknown>; objects?: Record<string, ObjectOverride>; added?: { id: string; type: string }[]; removed?: string[] };
  variables?: { name: string; type: string }[];
  board?: { instruments: unknown[] };
  run?: Record<string, unknown>;
  station_objects?: { objects: { id: string; type: string }[] };
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pair = (v: unknown): v is [string, string] => Array.isArray(v) && v.length === 2 && v.every(isText);

const VARIABLE_TYPES = ["number", "boolean", "enum", "text", "file", "matrix"];
const GROUP_KINDS = ["visual", "subsystem", "story"];
/** What a sheet may be (simplicial#9). */
const FLOW_TYPES: FlowType[] = ["signal", "step", "state", "model"];

/** The first thing wrong with a flow graph (a .psf's `flow`, a station's starter `[graph]`), in words, or null. */
export function graphProblem(flow: unknown): string | null {
  if (!isObj(flow)) return "flow must be an object";
  if (!Array.isArray(flow.nodes)) return "flow.nodes must be a list";
  if (!Array.isArray(flow.edges)) return "flow.edges must be a list";
  if (flow.flow !== undefined && !FLOW_TYPES.includes(flow.flow as FlowType)) return `flow.flow must be one of ${FLOW_TYPES.join(", ")}`;
  for (const [i, n] of flow.nodes.entries()) {
    if (!isObj(n) || !isText(n.id) || !isText(n.type)) return `flow.nodes[${i}] needs an id and a type`;
    if (n.params !== undefined && !isObj(n.params)) return `flow.nodes[${i}].params must be an object`;
    if (n.pos !== undefined && !(Array.isArray(n.pos) && n.pos.length === 2 && n.pos.every(isNum))) return `flow.nodes[${i}].pos must be two numbers`;
    if (n.rotation !== undefined && ![0, 90, 180, 270].includes(n.rotation as number)) return `flow.nodes[${i}].rotation must be 0, 90, 180, or 270`;
    if (n.mirror !== undefined && typeof n.mirror !== "boolean") return `flow.nodes[${i}].mirror must be a boolean`;
    if (n.commented !== undefined && typeof n.commented !== "boolean") return `flow.nodes[${i}].commented must be a boolean`;
    if (n.comment_mode !== undefined && n.comment_mode !== "out" && n.comment_mode !== "through") return `flow.nodes[${i}].comment_mode must be "out" or "through"`;
    if (n.comment !== undefined && typeof n.comment !== "string") return `flow.nodes[${i}].comment must be a string`;
    if (n.unfolded !== undefined && typeof n.unfolded !== "boolean") return `flow.nodes[${i}].unfolded must be a boolean`;
  }
  for (const [i, e] of flow.edges.entries()) {
    if (!isObj(e) || !pair(e.from) || !pair(e.to)) return `flow.edges[${i}] needs from and to as [block, port]`;
  }
  if (flow.groups !== undefined) {
    if (!Array.isArray(flow.groups)) return "flow.groups must be a list";
    for (const [i, g] of flow.groups.entries()) {
      if (!isObj(g) || !isText(g.id) || !GROUP_KINDS.includes(g.kind as string) || !Array.isArray(g.nodes)) return `flow.groups[${i}] needs an id, a kind and its nodes`;
    }
  }
  return null;
}

/** The first thing wrong with format 1's station and overrides, in words, or null. */
function refProblem(p: Record<string, unknown>): string | null {
  const { station: st, overrides: ov } = p;
  if (!isObj(st) || !isText(st.name)) return "station needs a name";
  for (const k of ["version", "sha256", "path"]) if (st[k] !== undefined && !isText(st[k])) return `station.${k} must be text`;
  if (ov === undefined) return null;
  if (!isObj(ov)) return "overrides must be an object";
  if (ov.variables !== undefined && !isObj(ov.variables)) return "overrides.variables must be an object";
  if (ov.objects !== undefined) {
    if (!isObj(ov.objects)) return "overrides.objects must be an object";
    for (const [id, o] of Object.entries(ov.objects)) {
      if (!isObj(o) || (o.props !== undefined && !isObj(o.props)) || (o.links !== undefined && !isObj(o.links))) return `overrides.objects.${id} must hold props, links or pos`;
    }
  }
  if (ov.added !== undefined) {
    if (!Array.isArray(ov.added)) return "overrides.added must be a list";
    for (const [i, o] of ov.added.entries()) if (!isObj(o) || !isText(o.id) || !isText(o.type)) return `overrides.added[${i}] needs an id and a type`;
  }
  if (ov.removed !== undefined && !(Array.isArray(ov.removed) && ov.removed.every(isText))) return "overrides.removed must be a list of ids";
  return null;
}

/** The first thing wrong with the optional parts, in words, or null. */
function partsProblem(p: Record<string, unknown>): string | null {
  const { station_objects, variables, board, run } = p;
  if (station_objects !== undefined) {
    if (!isObj(station_objects) || !Array.isArray(station_objects.objects)) return "station_objects.objects must be a list";
    for (const [i, o] of station_objects.objects.entries()) if (!isObj(o) || !isText(o.id) || !isText(o.type)) return `station_objects.objects[${i}] needs an id and a type`;
  }
  if (variables !== undefined) {
    if (!Array.isArray(variables)) return "variables must be a list";
    for (const [i, v] of variables.entries()) {
      if (!isObj(v) || !isText(v.name) || !VARIABLE_TYPES.includes(v.type as string)) return `variables[${i}] needs a name and a type`;
    }
  }
  if (board !== undefined && !(isObj(board) && Array.isArray(board.instruments))) return "board.instruments must be a list";
  if (run !== undefined) {
    if (!isObj(run)) return "run must be an object";
    for (const k of ["duration", "dt", "speed"]) if (run[k] !== undefined && !isNum(run[k])) return `run.${k} must be a number`;
    const o = run.solver_options;
    if (o !== undefined) {
      if (!isObj(o)) return "run.solver_options must be an object";
      for (const [k, v] of Object.entries(o)) if (!isNum(v)) return `run.solver_options.${k} must be a number`;
    }
  }
  return null;
}

/** A flow file's text as a flow file (format 1, or 0), or an error that says why not (for "Can't open x: …");
 *  reading changes nothing. `T` is the app's own type for it (Simplicial's generated `StationFlow`). */
export function parseFlow<T = FlowFile>(text: string): T {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("it isn't a flow file (not JSON)");
  }
  if (!isObj(data) || data.paperboat === undefined) throw new Error('it isn\'t a flow file (no "paperboat" version)');
  const v = data.paperboat;
  if (!(typeof v === "number" && Number.isInteger(v) && v >= 0)) throw new Error('its "paperboat" version must be a whole number');
  if (v > FLOW_FORMAT) throw new Error(`it was saved by a newer Simplicial (flow format ${v}; this one reads ${FLOW_FORMAT})`);
  if (v === 0 ? !isText(data.station) : !(isObj(data.station) && isText(data.station.name))) throw new Error("it doesn't say which station it was made on");
  const problem = (v === 0 ? null : refProblem(data)) ?? graphProblem(data.flow) ?? partsProblem(data);
  if (problem) throw new Error(`it is damaged: ${problem}`);
  return data as T;
}
