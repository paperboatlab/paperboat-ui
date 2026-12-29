// ResultsPlot's ⋯ › Export and ⋯ › Import (Results format, stage 8), the same in every app: Results (a `.pbr` of the
// shown signals, the visible range or all), CSV (the visible range or all; where the app chooses what is shown, every
// file's, as `shownCsv` writes it), MAT (v7), Picture PNG and SVG
// (`resultsSvg`'s drawing, `drawnFigure`; the PNG is that SVG on a canvas), Copy picture (Ctrl Shift C: the PNG on the
// clipboard, for the screenshot and annotation tool or any app); Import › CSV and MAT (OpenModelica's and Dymola's
// dsres). Each file is saved where `usePickSave` says and written by the app (`save`); without `save`, a browser
// download. A `.pbr` is the pbr service's to make, so a page carries no writer of one: Results, CSV and MAT of a file
// the service holds are its own (every sample, in the file's units), and Import sends the file to it, which writes the
// `.pbr` beside the one shown (with none shown, in its folder for runs). Of a live run, CSV and MAT are what the plot
// has.
import { type ReactNode, useRef } from "react";
import { download } from "../controls/download.ts";
import type { MenuEntry } from "../menus/Menu.tsx";
import { type PbrClient, pbrClient } from "../pbr/client.ts";
import { type CsvSignal, signalsCsv } from "../results/csv.ts";
import { type MatParameter, type MatSignal, resultsMat } from "../results/mat.ts";
import { figureSvg, SVG_INKS, type SvgFigure, type SvgInks } from "../results/svg.ts";
import { isLive } from "../results/resultsLive.ts";
import { importResults, isRemote, type RemoteResults } from "../results/resultsRemote.ts";
import { readDouble } from "../pbr/numbers.ts";
import { seriesColor, token } from "../theme/drawTokens.ts";
import { usePickSave } from "../workspace/Workspace.tsx";
import { needsHttps } from "../plainHttp.ts";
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
  /** The CSV of what the app chose to show (`shown`): every file's traces (`shownCsv`). Without it, the CSV is the
   * first file's. */
  csv?: (range: Range | null) => Promise<string>;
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
  /** Import › CSV and MAT: the `.pbr` the service made, opened, and its path in the service's folder. Without it, no
   * Import. */
  onImport?: (results: RemoteResults, path: string) => void;
  /** The service an import goes to while the run shown isn't one it holds; by default the relay at the server's root. */
  client?: PbrClient;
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

/** An SVG as a PNG at `scale` (the screen's pixel ratio) of the size it says: drawn onto a canvas. */
export async function svgPng(svg: string, scale = 2): Promise<Blob> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  const g = c.getContext("2d");
  if (!g) throw new Error("No canvas to draw the picture on");
  g.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(new Error("The picture could not be made"))), "image/png"),
  );
}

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
  /** Its service's export and import routes; an earlier service has neither. */
  const exporter = held?.serves("export") ? held : null;
  const older = !!held && !held.serves("import");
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

  const picture = (): string => {
    const fig = src.figure();
    if (!fig) throw new Error("Nothing drawn");
    const [w, h] = src.size();
    const [width, height] = [Math.max(320, Math.round(w)), Math.max(200, Math.round(h))];
    return figureSvg(fig, { width, height, inks: pictureInks(src.element()) });
  };
  const png = async () =>
    svgPng(picture(), Math.max(2, (typeof devicePixelRatio === "number" && devicePixelRatio) || 1));

  const csv = (all: boolean) => {
    const range = all ? null : src.visible();
    const title = all ? "Export CSV, all" : "Export CSV, the visible range";
    const own = src.csv;
    if (own) {
      const data = async () => {
        const text = await own(range);
        if (!text) throw new Error("Nothing drawn"); // an x–y with no pair
        return new Blob([text], { type: "text/csv" });
      };
      return saveAs(`${stem}.csv`, data, title);
    }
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
      title,
    );
  };
  const pbr = (all: boolean) => {
    if (!exporter) return;
    const range = all ? null : src.visible();
    const signals = shownIds((d) => d.trace.signal.id);
    return saveAs(
      `${stem}${all ? "" : "-detail"}.pbr`,
      () => exporter.export("pbr", { signals, ...between(range) }),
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
    saveAs(`${stem}.svg`, async () => new Blob([picture()], { type: "image/svg+xml" }), "Export picture, SVG");
  const pngFile = () => saveAs(`${stem}.png`, png, "Export picture, PNG");
  const copyPicture = () => {
    if (!src.figure()) return;
    if (!navigator.clipboard) return notice(needsHttps("Copying a picture"), true);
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
      const made = held
        ? await held.import(kind, file, fileStem(title), title)
        : await importResults(o.client ?? pbrClient(), kind, file, fileStem(title), title);
      notice(`Imported ${made.path}`);
      o.onImport?.(made.results, made.path);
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
  const blank = !r || !src.drawn().length; // a picture, and `src.csv`, take every file's
  const noCsv = src.csv ? blank : nothing;
  // a source in memory has no file to take a part of
  const inMemory = !r || !isLive(r) ? undefined : r.live ? "while it runs" : "needs a results file";
  // Without the service's export there is no `.pbr` of a part, and a file's thinned samples aren't every sample.
  const thinned = !exporter && src.drawn().some((d) => d.trace.thinned);
  const why = inMemory ?? (exporter ? undefined : held ? "needs Paperboat 0.15" : "needs Paperboat");
  const samplesWhy = thinned ? "needs Paperboat 0.15" : undefined;
  const csvThinned = thinned && !src.csv; // which reads every sample itself
  const csvWhy = src.csv ? undefined : samplesWhy;
  const timeMode = src.visible() !== null;
  const items: MenuEntry[] = [
    { group: "Export" },
    {
      id: "export-results",
      label: "Results (.pbr), visible range…",
      meta: why ? undefined : "the shown signals", // off, it says why there instead
      disabled: nothing || !exporter || !timeMode,
      why,
      run: () => void pbr(false),
    },
    {
      id: "export-results-all",
      label: "Results (.pbr), all…",
      disabled: nothing || !exporter,
      why,
      run: () => void pbr(true),
    },
    {
      id: "export-csv",
      label: "CSV, visible range",
      disabled: noCsv || csvThinned || !timeMode,
      why: csvWhy,
      run: () => void csv(false),
    },
    {
      id: "export-csv-all",
      label: "CSV, all",
      disabled: noCsv || csvThinned,
      why: csvWhy,
      run: () => void csv(true),
    },
    { id: "export-mat", label: "MAT…", disabled: nothing || thinned, why: samplesWhy, run: () => void mat() },
    { id: "export-png", label: "Picture, PNG", disabled: blank, run: () => void pngFile() },
    { id: "export-svg", label: "Picture, SVG", disabled: blank, run: () => void svgFile() },
    { id: "copy-picture", label: "Copy picture", shortcut: "Ctrl Shift C", disabled: blank, run: copyPicture },
  ];
  if (o.onImport)
    items.push(
      "-",
      { group: "Import" },
      {
        id: "import-csv",
        label: "CSV…",
        disabled: older,
        why: older ? "needs Paperboat 0.15" : undefined,
        run: () => importFile("csv"),
      },
      {
        id: "import-mat",
        label: "MAT (dsres)…",
        meta: older ? undefined : "OpenModelica, Dymola",
        disabled: older,
        why: older ? "needs Paperboat 0.15" : undefined,
        run: () => importFile("mat"),
      },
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
