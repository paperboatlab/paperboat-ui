// FlowPreview as one SVG, for a page made without React or a browser (Malachite reader's pages, a static site): the
// same plates, ports, wires, frames and stubs at the same places (previewDrawing), fitted to a width, never zoomed.
// Pure: no DOM, so it runs in Node. Coloured by the kit's tokens through its `fp-svg` classes (canvas.css), and still
// legible without them (each mark is drawn in currentColor). Names are escaped: they come from the file.
import type { FlowFileGraph, FlowFileGroup } from "../flowfile.ts";
import { GROUP_KIND, previewDrawing, previewLayout, type PreviewPorts } from "./flowPreviewModel.ts";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** A number as SVG writes it: at most two decimals, no trailing zeros. */
const n = (v: number) => String(Math.round(v * 100) / 100);
const path = (d: string) => d.replace(/-?\d+\.\d+/g, (x) => n(Number(x)));

export type FlowPreviewSvgOptions = {
  /** One group, subsystem or story of the flow: only its blocks, with stubs for the wires to the rest. */
  scope?: FlowFileGroup;
  /** The width it is fitted to, in px (FlowPreview's box). */
  width?: number;
  /** The tallest it is fitted to, in px. */
  maxHeight?: number;
  /** Its accessible name. */
  label?: string;
  /** Each block's own ports, from a block catalogue: drawn even with no wire on them. */
  ports?: PreviewPorts;
};

/** The flow (or its part) as an `<svg>` element's markup, or "" when there is no block to draw. */
export function flowPreviewSvg(graph: FlowFileGraph, o: FlowPreviewSvgOptions = {}): string {
  const d = previewDrawing(previewLayout(graph, o.scope, o.ports), o.width ?? 640, o.maxHeight ?? 360);
  if (!d) return "";
  const out: string[] = [];
  for (const f of d.frames)
    out.push(
      `<g class="fp-svg-frame"><rect x="${n(f.left)}" y="${n(f.top)}" width="${n(f.w)}" height="${n(f.h)}" rx="6" fill="none" stroke="currentColor" stroke-opacity="0.45" stroke-dasharray="4 3"/><text x="${n(f.left + 6)}" y="${n(f.top + 12)}" font-size="10" fill="currentColor" fill-opacity="0.7">${esc(f.label)}</text></g>`,
    );
  for (const w of d.wires)
    out.push(
      `<g class="fp-svg-wire${w.step ? " fp-step" : ""}"><path d="${path(w.d)}" fill="none" stroke="currentColor" stroke-width="${w.step ? 2 : 1.2}"/>${w.arrow ? `<path class="fp-arrow" d="${path(w.arrow)}" fill="currentColor"/>` : ""}</g>`,
    );
  for (const s of d.stubs)
    out.push(
      `<g class="fp-svg-stub"><path d="${path(s.d)}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 3"/></g>`,
    );
  for (const { plate: p, left, top, w, h, font, ins, outs } of d.plates) {
    const words = p.group
      ? [GROUP_KIND[p.group]]
      : p.type.split("_").map((s, i, all) => (i < all.length - 1 ? `${s}_` : s));
    const line = font * 0.85 * 1.15,
      y0 = top + h / 2 - ((words.length - 1) * line) / 2;
    out.push(
      `<g class="fp-svg-block${p.group ? " fp-group" : ""}" role="img" aria-label="${esc(`${p.label}: ${p.type}`)}"><title>${esc(`${p.label}: ${p.type}`)}</title>` +
        (p.group
          ? `<rect class="fp-svg-shadow" x="${n(left + 3)}" y="${n(top + 3)}" width="${n(w)}" height="${n(h)}" rx="6" fill="none" stroke="currentColor" stroke-opacity="0.45"/>`
          : "") +
        `<rect class="fp-svg-plate" x="${n(left)}" y="${n(top)}" width="${n(w)}" height="${n(h)}" rx="6" fill="none" stroke="currentColor" stroke-opacity="${p.group ? 1 : 0.45}" stroke-width="${p.group ? 1.5 : 1}"/>` +
        ins
          .map(
            (y) =>
              `<circle class="fp-svg-port fp-in" cx="${n(left)}" cy="${n(top + y)}" r="2.5" fill="none" stroke="currentColor"/>`,
          )
          .join("") +
        outs
          .map(
            (y) =>
              `<circle class="fp-svg-port fp-out" cx="${n(left + w)}" cy="${n(top + y)}" r="2.5" fill="currentColor" stroke="currentColor"/>`,
          )
          .join("") +
        `<text class="fp-svg-type" x="${n(left + w / 2)}" text-anchor="middle" font-size="${n(font * 0.85)}" font-weight="500" fill="currentColor">${words
          .map(
            (s, i) =>
              `<tspan x="${n(left + w / 2)}" y="${n(y0 + i * line)}" dominant-baseline="middle">${esc(s)}</tspan>`,
          )
          .join("")}</text>` +
        `<text class="fp-svg-cap" x="${n(left + w / 2)}" y="${n(top + h + 3 + font * 1.05)}" text-anchor="middle" font-size="${n(font * 1.05)}" fill="currentColor" fill-opacity="0.7">${esc(p.label)}</text></g>`,
    );
  }
  // the names over the plates, as FlowPreview has them: none is hidden behind a block
  for (const s of d.stubs)
    out.push(
      `<g class="fp-svg-stub"><text x="${n(s.out ? s.x + 48 : s.x - 40)}" y="${n(s.y)}" dominant-baseline="middle" text-anchor="${s.out ? "start" : "end"}" font-size="10" fill="currentColor" fill-opacity="0.7">${esc(s.other)}</text></g>`,
    );
  const label = o.label ?? "A flow";
  return `<svg class="fp-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.w} ${d.h}" width="${d.w}" height="${d.h}" role="img" aria-label="${esc(label)}">${out.join("")}</svg>`;
}
