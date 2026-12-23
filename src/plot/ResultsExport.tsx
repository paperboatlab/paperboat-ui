// ResultsPlot's ⋯ › Export and ⋯ › Import (Results format, stage 8), the same in every app: Results (a `.pbr` of the
// shown signals, the visible range or all, through `resultsSubset`), CSV (the visible range or all, `signalsCsv`),
// MAT (v7, `resultsMat`), Picture PNG and SVG (`resultsSvg`'s drawing, `drawnFigure`; the PNG is that SVG on a
// canvas), Copy picture (Ctrl Shift C: the PNG on the clipboard, for the screenshot and annotation tool or any app);
// Import › CSV and MAT (OpenModelica's and Dymola's dsres) make a `.pbr`. Each file is saved where `usePickSave`
// says and written by the app (`save`); without `save`, a browser download. Of a file the pbr service holds, Results,
// CSV and MAT are the service's (every sample, in the file's units), and Import sends the file to it, which writes
// the `.pbr` beside the one shown.
import { type ReactNode, useRef } from "react";
import { download } from "../controls/download.ts";
import type { MenuEntry } from "../menus/Menu.tsx";
import { readResults, type Results } from "../results/resultsRead.ts";
import { type CsvSignal, csvResults, signalsCsv } from "../results/csv.ts";
import { type MatParameter, type MatSignal, dsresResults, resultsMat } from "../results/mat.ts";
import { resultsSubset } from "../results/resultsExport.ts";
import { figureSvg, SVG_INKS, type SvgFigure, type SvgInks } from "../results/svg.ts";
import { isLive } from "../results/resultsLive.ts";
import { isRemote, type RemoteResults } from "../results/resultsRemote.ts";
import { readDouble } from "../pbr/numbers.ts";
import { seriesColor, token } from "../theme/drawTokens.ts";
import { usePickSave } from "../workspace/Workspace.tsx";
import type { Drawn, Range } from "./resultsplot/model.ts";
import type { ResultsInput } from "./resultsplot/traces.ts";

/** Where the plot's exports go: the app writes `data` at `path` (from the system's save dialog, or the path typed). */
export type ResultsSave = (path: string, data: Blob) => Promise<void>;

/** What the plot gives its exports, read when an item runs. */
export type ExportSource = {
  /** The first file: the run shown. */
  results: ResultsInput | undefined;
  /** The traces drawn now (each compared file's too). */
  drawn: () => readonly Drawn[];
  /** The time span shown (in time), or null when the plot shows another mode. */
  visible: () => Range | null;
  /** The picture: what is drawn now, as a figure. */
  figure: () => SvgFigure | null;
  /** The size drawn, in CSS pixels. */
  size: () => [number, number];
  /** The element whose tokens colour the picture. */
  element: () => Element | null;
};

export type ResultsExportOptions = {
  save?: ResultsSave;
  /** The home folder, for the typed path's ~. */
  home?: string;
  /** Import › CSV and MAT: the `.pbr` made, saved at `path` (null: downloaded). Without it, no Import. Beside a file
   * the service holds it is the service's, at a path in its folder. */
  onImport?: (results: Results | RemoteResults, path: string | null) => void;
  /** What an export did, or why it failed: for the app's toast. */
  onNotice?: (text: string, failed?: boolean) => void;
};

/** A file name from a title: its words joined by -, lower case, or `results`. */
export function fileStem(title: unknown): string {
  const s = typeof title === "string" ? title : "";
  const stem = s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return stem || "results";
}

/** The picture's inks: the theme's (by its panel's lightness) with the page's series colours. */
export function pictureInks(el: Element | null): SvgInks {
  const panel = token("--surface-panel", "#eaeae6", el);
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(panel);
  const dark = m ? Number.parseInt(m[1], 16) + Number.parseInt(m[2], 16) + Number.parseInt(m[3], 16) < 384 : false;
  const base = SVG_INKS[dark ? "dark" : "light"];
  return { ...base, series: base.series.map((c, k) => seriesColor(k, el) || c) };
}

/** An SVG as a PNG at `scale` (the screen's pixel ratio): drawn onto a canvas. */
export async function svgPng(svg: string, [w, h]: [number, number], scale = 2): Promise<Blob> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const g = c.getContext("2d");
  if (!g) throw new Error("No canvas to draw the picture on");
  g.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(new Error("The picture could not be made"))), "image/png"),
  );
}

const zipBlob = async (w: { zip(): ReadableStream<Uint8Array> }) =>
  new Blob([await new Response(w.zip()).arrayBuffer()], { type: "application/zip" });

/** The drawn traces of the first file (not differences), each once, in their units as shown. */
function shownOf(drawn: readonly Drawn[]) {
  const seen = new Set<string>();
  return drawn.filter((d) => {
    if (d.diff || d.trace.file !== 0 || seen.has(d.trace.key)) return false;
    seen.add(d.trace.key);
    return true;
  });
}
function samples(d: Drawn): { t: Float64Array; v: Float64Array } {
  const { t, v, n } = d.trace.minmax;
  const ts = new Float64Array(n);
  const vs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    ts[i] = t[i];
    vs[i] = v[i] * d.conv.scale + d.conv.offset;
  }
  return { t: ts, v: vs };
}

/** ResultsPlot's Export and Import: the ⋯ menu's two groups, Copy picture (its key), and the element to put in the
 * tree (the typed path's dialog, the file input). */
export function useResultsExport(
  src: ExportSource,
  o: ResultsExportOptions,
): { items: MenuEntry[]; copyPicture: () => void; element: ReactNode } {
  const { pick, element: picking } = usePickSave();
  const input = useRef<HTMLInputElement>(null);
  const importing = useRef<"csv" | "mat">("csv");
  const r = src.results;
  const stem = fileStem(r?.manifest.title);
  const notice = (text: string, failed?: boolean) => o.onNotice?.(text, failed);
  /** The run shown, when the service holds it. */
  const held = r && isRemote(r) ? r : null;
  /** Its service's export and import routes; an earlier service has neither, and the page does what it can alone. */
  const exporter = held?.serves("export") ? held : null;
  const importer = held?.serves("import") ? held : null;
  const shownIds = (of: (d: Drawn) => string) => [...new Set(shownOf(src.drawn()).map(of))];
  const between = (range: Range | null) => (range ? { from: range[0], to: range[1] } : {});

  /** Save `data` as `name`: where the user says, written by the app, else downloaded. The path, or null. */
  const saveAs = async (name: string, data: () => Promise<Blob>, title: string): Promise<string | null | false> => {
    const ext = name.slice(name.lastIndexOf(".") + 1);
    try {
      if (!o.save) {
        download(name, await data());
        return null;
      }
      const path = await pick({ name, types: [ext], title, home: o.home, ok: "Save" });
      if (!path) return false;
      await o.save(path, await data());
      notice(`Saved ${path}`);
      return path;
    } catch (e) {
      notice(`${title}: ${(e as Error).message}`, true);
      return false;
    }
  };

  const picture = (): { svg: string; size: [number, number] } | null => {
    const fig = src.figure();
    if (!fig) return null;
    const [w, h] = src.size();
    const size: [number, number] = [Math.max(320, Math.round(w)), Math.max(200, Math.round(h))];
    return { svg: figureSvg(fig, { width: size[0], height: size[1], inks: pictureInks(src.element()) }), size };
  };
  const png = async () => {
    const p = picture();
    if (!p) throw new Error("Nothing drawn");
    return svgPng(p.svg, p.size, Math.max(2, (typeof devicePixelRatio === "number" && devicePixelRatio) || 1));
  };

  const csv = (all: boolean) => {
    const range = all ? null : src.visible();
    const signals: CsvSignal[] = shownOf(src.drawn()).map((d) => ({
      label: d.trace.label,
      unit: d.unit,
      ...samples(d),
    }));
    return saveAs(
      `${stem}.csv`,
      async () =>
        exporter
          ? exporter.export("csv", { signals: shownIds((d) => d.trace.column), ...between(range) })
          : new Blob([signalsCsv(signals, range?.[0], range?.[1])], { type: "text/csv" }),
      all ? "Export CSV, all" : "Export CSV, the visible range",
    );
  };
  const pbr = (all: boolean) => {
    if (!r || isLive(r) || (held && !exporter)) return;
    const range = all ? null : src.visible();
    const signals = shownIds((d) => d.trace.signal.id);
    return saveAs(
      `${stem}${all ? "" : "-detail"}.pbr`,
      async () =>
        exporter
          ? exporter.export("pbr", { signals, ...between(range) })
          : zipBlob(await resultsSubset(r as Results, { signals, ...(range ? { range } : {}) })),
      "Export results",
    );
  };
  const mat = () => {
    if (!r) return;
    return saveAs(
      `${stem}.mat`,
      async () => {
        if (exporter) return exporter.export("mat", { signals: shownIds((d) => d.trace.column) });
        const signals: MatSignal[] = shownOf(src.drawn()).map((d) => ({
          id: d.trace.column,
          unit: d.unit,
          ...samples(d),
        }));
        const parameters: MatParameter[] = [];
        for (const p of isLive(r) ? [] : await r.parameters().catch(() => [])) {
          if (typeof p.name !== "string" || p.value === null) continue;
          const x = typeof p.value === "number" ? p.value : readDouble(p.value);
          parameters.push({ name: p.name, value: x ?? String(p.value) });
        }
        return new Blob([(await resultsMat(signals, parameters)) as BlobPart], { type: "application/x-matlab-data" });
      },
      "Export MAT",
    );
  };
  const svgFile = () =>
    saveAs(
      `${stem}.svg`,
      async () => {
        const p = picture();
        if (!p) throw new Error("Nothing drawn");
        return new Blob([p.svg], { type: "image/svg+xml" });
      },
      "Export picture, SVG",
    );
  const pngFile = () => saveAs(`${stem}.png`, png, "Export picture, PNG");
  const copyPicture = () => {
    if (!src.figure()) return;
    // The clipboard takes the PNG's promise at once, while the press still counts as the user's.
    navigator.clipboard
      .write([new ClipboardItem({ "image/png": png() })])
      .then(() => notice("Picture copied"))
      .catch((e: Error) => notice(`Copy picture: ${e.message}`, true));
  };

  const onFile = async (file: File) => {
    const kind = importing.current;
    const title = file.name.replace(/\.[^.]*$/, "");
    try {
      if (importer) {
        const made = await importer.import(kind, file, fileStem(title), title);
        notice(`Imported ${made.path}`);
        o.onImport?.(made.results, made.path);
        return;
      }
      const written =
        kind === "csv"
          ? await csvResults(await file.text(), { title })
          : await dsresResults(new Uint8Array(await file.arrayBuffer()), { title });
      const blob = await zipBlob(written);
      const path = await saveAs(`${fileStem(title)}.pbr`, async () => blob, `Import ${kind.toUpperCase()}`);
      if (path === false) return;
      o.onImport?.(await readResults(blob), path);
    } catch (e) {
      notice(`Import ${kind.toUpperCase()}: ${(e as Error).message}`, true);
    }
  };
  const importFile = (kind: "csv" | "mat") => {
    importing.current = kind;
    const el = input.current;
    if (!el) return;
    el.accept = kind === "csv" ? ".csv,text/csv" : ".mat";
    el.value = "";
    el.click();
  };

  const nothing = !r || !shownOf(src.drawn()).length;
  const live = !!r && isLive(r);
  // A file held by an earlier service: no subset of it here, and its thinned samples aren't every sample.
  const older = held && !exporter ? "needs Paperboat 0.15" : undefined;
  const thinned = !exporter && src.drawn().some((d) => d.trace.thinned);
  const why = live ? "while it runs" : older;
  const samplesWhy = thinned ? "needs Paperboat 0.15" : undefined;
  const timeMode = src.visible() !== null;
  const items: MenuEntry[] = [
    { group: "Export" },
    {
      id: "export-results",
      label: "Results (.pbr), visible range…",
      meta: why ? undefined : "the shown signals", // off, it says why there instead
      disabled: nothing || live || !!older || !timeMode,
      why,
      run: () => void pbr(false),
    },
    {
      id: "export-results-all",
      label: "Results (.pbr), all…",
      disabled: nothing || live || !!older,
      why,
      run: () => void pbr(true),
    },
    {
      id: "export-csv",
      label: "CSV, visible range",
      disabled: nothing || thinned || !timeMode,
      why: samplesWhy,
      run: () => void csv(false),
    },
    {
      id: "export-csv-all",
      label: "CSV, all",
      disabled: nothing || thinned,
      why: samplesWhy,
      run: () => void csv(true),
    },
    { id: "export-mat", label: "MAT…", disabled: nothing || thinned, why: samplesWhy, run: () => void mat() },
    { id: "export-png", label: "Picture, PNG", disabled: nothing, run: () => void pngFile() },
    { id: "export-svg", label: "Picture, SVG", disabled: nothing, run: () => void svgFile() },
    { id: "copy-picture", label: "Copy picture", shortcut: "Ctrl Shift C", disabled: nothing, run: copyPicture },
  ];
  if (o.onImport)
    items.push(
      "-",
      { group: "Import" },
      { id: "import-csv", label: "CSV…", run: () => importFile("csv") },
      { id: "import-mat", label: "MAT (dsres)…", meta: "OpenModelica, Dymola", run: () => importFile("mat") },
    );
  const element = (
    <>
      {picking}
      {o.onImport && (
        <input
          ref={input}
          type="file"
          hidden
          aria-hidden
          tabIndex={-1}
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) void onFile(f);
          }}
        />
      )}
    </>
  );
  return { items, copyPicture, element };
}
