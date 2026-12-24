// Two made-up hubs of a control lab, always the same: areas, projects, campaigns and runs, each note linking what
// belongs to it, a logbook whose weeks link the week before, lists that everybody links to (Symbols, Parameters…),
// links across the projects, and files linked to nothing. Deep, uneven and full of links that are no chain: what the
// tree has to draw. Used by the tree's tests and the demo page (demo/graph.html?hub=lab).
import type { GraphLink, GraphNode } from "../../src/graph/NoteGraph.tsx";
import { fileIconFor } from "../../src/icons/fileTypes.ts";

export type LabHub = { root: string; nodes: GraphNode[]; links: GraphLink[] };

type Size = {
  areas: number;
  projects: [number, number];
  campaigns: [number, number];
  runs: [number, number];
  /** How many runs have an analysis. */
  deep: number;
  papers: number;
  equipment: number;
  weeks: number;
  /** Links from a note to other projects. */
  cross: [number, number];
  lone: number;
};

const AREAS = [
  "Pendulums",
  "Motor bench",
  "Hydraulics",
  "Ball and beam",
  "Cranes",
  "Soft robots",
  "Walking robots",
  "Vision",
  "Thermal rig",
  "Teaching",
  "Batteries",
  "Wind tunnel",
  "Satellite table",
  "Ship models",
  "Exoskeleton",
  "Power grid",
];
const PROJECTS = [
  "Swing-up",
  "Friction model",
  "Sliding mode",
  "Observer",
  "Identification",
  "Energy control",
  "Gain schedule",
  "Saturation",
  "Delay study",
  "Predictive control",
  "Learning control",
  "Fault detection",
  "Sensor fusion",
  "Calibration",
  "Trajectory plan",
  "Robustness",
];
const CAMPAIGNS = [
  "Spring campaign",
  "Summer campaign",
  "Autumn campaign",
  "Winter campaign",
  "Noise tests",
  "Load tests",
  "Long runs",
  "Step tests",
];
const AUTHORS = ["Åström", "Furuta", "Khalil", "Slotine", "Ljung", "Kalman", "Utkin", "Spong"];
const PARTS = ["Encoder", "Drive", "Load cell", "Camera", "Supply", "Valve", "Amplifier", "Gearbox"];
const LISTS = ["Symbols", "Parameters", "Safety rules", "Equipment", "Reading list"];

function labHub(name: string, seed: number, size: Size): LabHub {
  let s = seed;
  const random = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const between = ([a, b]: readonly [number, number]) => a + Math.floor(random() * (b - a + 1)),
    pick = <T>(of: readonly T[]) => of[Math.floor(random() * of.length)];
  const mixed = <T>(of: readonly T[]) => {
    const a = [...of];
    for (let i = a.length; --i > 0; ) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const files: { label: string; type: string }[] = [],
    links: [number, number][] = [],
    notes: number[] = [];
  const add = (label: string, type: string, from?: number) => {
    const i = files.push({ label, type }) - 1;
    if (from !== undefined) links.push([from, i]);
    if (type === "md") notes.push(i);
    return i;
  };

  const root = add(name, "md"),
    lists = LISTS.map((t) => add(t, "md", root)),
    [, , , equipment, reading] = lists;
  for (let i = 0; i < size.papers; i++)
    add(
      `${pick(AUTHORS)} ${between([1968, 2026])}${random() < 0.3 ? " b" : ""}`,
      random() < 0.6 ? "md" : "html",
      reading,
    );
  for (let i = 0; i < size.equipment; i++)
    add(`${pick(PARTS)} ${between([100, 999])}`, pick(["md", "jpg", "jpg"]), equipment);
  const side = new Set(notes.filter((i) => i !== root && !lists.includes(i))); // the papers' and the parts' notes

  const projects: number[] = [];
  let run = 100;
  for (const area of AREAS.slice(0, size.areas)) {
    const a = add(area, "md", root);
    for (const title of mixed(PROJECTS).slice(0, between(size.projects))) {
      const p = add(title, "md", a),
        file = title.toLowerCase().replace(/ /g, "-");
      projects.push(p);
      const model = add("Model", "md", p);
      for (const [type, stem] of [
        ["mo", file],
        ["psf", file],
        ["pst", `${file}-station`],
        ["jl", `${file}-fit`],
      ])
        if (random() < 0.75) add(`${stem}.${type}`, type, model);
      if (random() < 0.5) add(`${file}-diagram.svg`, "svg", model);
      const results = add("Results", "md", p);
      for (let i = between([1, 5]); i--; ) add(`${file}-figure-${i + 1}.png`, "png", results);
      if (random() < 0.5) add(`${file}-report.html`, "html", results);
      const experiments = add("Experiments", "md", p);
      for (const campaign of mixed(CAMPAIGNS).slice(0, between(size.campaigns))) {
        const c = add(campaign, "md", experiments);
        for (let i = between(size.runs); i--; ) {
          const r = run++,
            note = add(`Run ${r}`, "md", c);
          add(`run-${r}.csv`, "csv", note);
          if (random() < 0.5) add(`run-${r}.png`, "png", note);
          if (random() < size.deep) {
            const analysis = add(`Analysis of run ${r}`, "md", note);
            add(`analysis-${r}.jl`, "jl", analysis);
            if (random() < 0.6) add(`spectrum-${r}.png`, "png", analysis);
            if (random() < 0.3) {
              const questions = add(`Questions on run ${r}`, "md", analysis);
              if (random() < 0.6) add(`Answer on run ${r}`, "md", questions);
            }
          }
        }
      }
    }
  }
  const weeks: number[] = [];
  let week = add("Logbook", "md", root);
  for (let i = size.weeks; i; i--) weeks.push((week = add(`Week ${i}`, "md", week)));

  // the links that are no chain: to the lists, to other projects, and from the logbook
  const from = notes.filter((i) => i !== root && !lists.includes(i) && !side.has(i)),
    far = from.filter(() => random() < 0.12);
  for (const i of from) {
    for (const list of lists) if (random() < 0.16) links.push([i, list]);
    for (let j = between(size.cross); j--; ) links.push([i, random() < 0.93 ? pick(projects) : pick(far)]);
  }
  for (const i of side) if (random() < 0.12) links.push([i, pick(projects)]);
  for (const i of weeks) for (let j = between([2, 6]); j--; ) links.push([i, pick(projects)]);
  for (let i = 0; i < size.lone; i++)
    add(`${pick(["Idea", "Meeting", "Draft", "Scratch", "pasted"])} ${between([1, 900])}`, pick(["md", "md", "png"]));

  const once = new Set<string>(),
    id = (i: number) => `${i}`;
  return {
    root: id(root),
    nodes: files.map((f, i) => ({ id: id(i), label: f.label, ...fileIconFor(`x.${f.type}`, "file") })),
    links: links
      .filter(([a, b]) => a !== b && !once.has(`${a} ${b}`) && once.add(`${a} ${b}`))
      .map(([a, b]) => ({ source: id(a), target: id(b) })),
  };
}

/** 2 226 files and 5 209 links. */
export const furutaLab = () =>
  labHub("Furuta Lab", 7, {
    areas: 9,
    projects: [4, 6],
    campaigns: [1, 2],
    runs: [4, 9],
    deep: 0.3,
    papers: 60,
    equipment: 40,
    weeks: 16,
    cross: [1, 4],
    lone: 36,
  });

/** 7 073 files and 21 027 links. */
export const furutaInstitute = () =>
  labHub("Furuta Institute", 11, {
    areas: 16,
    projects: [5, 8],
    campaigns: [1, 3],
    runs: [5, 10],
    deep: 0.32,
    papers: 140,
    equipment: 80,
    weeks: 24,
    cross: [2, 6],
    lone: 90,
  });
