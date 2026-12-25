// Anchors: marks placed on the app itself rather than on pixels. An anchor names an element of the captured page
// (a help id, a data attribute, a CSS selector, an accessible label, visible text, or editor lines) and is
// resolved to that element's box at capture time, so a scene re-renders correctly after every release. Moved from
// Shots (paperboatlab/shots src/anchor.ts) so the apps and Shots find parts the same way. No React, no Node: the
// in-page functions (`resolveInPage`, `candidatesInPage`) use nothing from outside themselves, so a driver such as
// Shots can hand them to `page.evaluate` whole.

import type { Point, Rect } from "./marksModel.ts";

export type { Point, Rect };

export type Anchor = {
  help?: string; // [data-help="…"]: the docs' help ids, the most stable anchor
  attr?: string; // any attribute: "data-panel=files", or "data-panel" for presence
  css?: string; // a CSS selector
  label?: string; // the accessible name: aria-label, or title
  text?: string; // visible text, matched whole (spaces collapsed); the innermost element holding it
  lines?: [number, number] | number; // code editor lines (CodeMirror), first and last, by their line numbers
  in?: Anchor; // look only inside this element
  nth?: number; // the nth match (1 = first) when several are visible
  pad?: number | [number, number]; // grow the box (negative: shrink)
};

export const ANCHOR_KEYS = ["help", "attr", "css", "label", "text", "lines"] as const;
export const PLACES = [
  "center",
  "top",
  "bottom",
  "left",
  "right",
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
] as const;
export type Place = (typeof PLACES)[number];

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
export const isAnchor = (x: unknown): x is Anchor => isObj(x) && ANCHOR_KEYS.some((k) => k in x);

/** The problems with one anchor (empty when it is fine). `where` prefixes each. */
export function anchorProblems(a: unknown, where: string): string[] {
  if (!isObj(a)) return [`${where}: an anchor is a table such as { label = "Files" }`];
  const kinds = ANCHOR_KEYS.filter((k) => k in a);
  const p: string[] = [];
  if (kinds.length !== 1)
    p.push(
      `${where}: an anchor names one of ${ANCHOR_KEYS.join(", ")} (it has ${kinds.length ? kinds.join(" and ") : "none"})`,
    );
  for (const k of ["help", "attr", "css", "label", "text"] as const)
    if (k in a && (typeof a[k] !== "string" || !(a[k] as string).trim())) p.push(`${where}: ${k} must be some text`);
  if ("lines" in a) {
    const l = a.lines;
    const ok =
      (Number.isInteger(l) && (l as number) > 0) ||
      (Array.isArray(l) && l.length === 2 && l.every((n) => Number.isInteger(n) && n > 0) && l[0] <= l[1]);
    if (!ok) p.push(`${where}: lines is a line number or [first, last]`);
  }
  if ("nth" in a && !(Number.isInteger(a.nth) && (a.nth as number) >= 1)) p.push(`${where}: nth counts from 1`);
  if (
    "pad" in a &&
    !(
      typeof a.pad === "number" ||
      (Array.isArray(a.pad) && a.pad.length === 2 && a.pad.every((n) => typeof n === "number"))
    )
  )
    p.push(`${where}: pad is a number or [x, y]`);
  if ("in" in a) p.push(...anchorProblems(a.in, `${where} (in)`));
  const extra = Object.keys(a).filter((k) => ![...ANCHOR_KEYS, "in", "nth", "pad"].includes(k as never));
  if (extra.length) p.push(`${where}: an anchor does not take ${extra.join(", ")}`);
  return p;
}

/** A short human name for an anchor, for messages and the editor: `label "Files"`, `lines 19–24 in label "Script"`. */
export function describe(a: Anchor): string {
  const k = ANCHOR_KEYS.find((x) => x in a)!;
  const v = a[k];
  // a canvas's block is anchored by an attribute, and is a block to a person
  const block = k === "attr" ? /^data-block=(.*)$/.exec(String(v))?.[1] : undefined;
  let s =
    block !== undefined
      ? `block ${JSON.stringify(block)}`
      : k === "lines"
        ? `lines ${Array.isArray(v) ? (v[0] === v[1] ? v[0] : `${v[0]}–${v[1]}`) : v}`
        : `${k} ${JSON.stringify(v)}`;
  if (a.nth) s += ` #${a.nth}`;
  if (a.in) s += ` in ${describe(a.in)}`;
  return s;
}

/** The key for an anchor in a resolved map: the same anchor always gives the same key. */
export function anchorKey(a: Anchor): string {
  const norm = (x: Anchor): unknown =>
    Object.fromEntries(
      Object.keys(x)
        .filter((k) => k !== "pad")
        .sort()
        .map((k) => [k, k === "in" ? norm(x.in!) : (x as any)[k]]),
    );
  return JSON.stringify(norm(a));
}

export type Found = { rect: Rect } | { error: string };

/**
 * Runs in the page (it is passed to page.evaluate whole, so it uses nothing from outside itself).
 * Resolves each anchor to the box of the one visible element it names, or says why it can't.
 */
export function resolveInPage(q: Anchor[] | { anchors: Anchor[]; scroll: boolean }): Found[] {
  const anchors = Array.isArray(q) ? q : q.anchors,
    scroll = !Array.isArray(q) && q.scroll;
  const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    if (!scroll && (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth)) return false;
    return (
      !(el as any).checkVisibility || (el as any).checkVisibility({ opacityProperty: true, visibilityProperty: true })
    );
  };
  const cssEsc = (s: string) => ((window as any).CSS?.escape ? CSS.escape(s) : s.replace(/["\\]/g, "\\$&"));
  const desc = (a: Anchor): string => {
    const k = (["help", "attr", "css", "label", "text", "lines"] as const).find((x) => x in a)!;
    return `${k} ${JSON.stringify((a as any)[k])}${a.in ? ` in ${desc(a.in)}` : ""}`;
  };
  const rectOf = (els: Element[]): [number, number, number, number] => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const e of els) {
      const r = e.getBoundingClientRect();
      x0 = Math.min(x0, r.left);
      y0 = Math.min(y0, r.top);
      x1 = Math.max(x1, r.right);
      y1 = Math.max(y1, r.bottom);
    }
    return [x0, y0, x1 - x0, y1 - y0];
  };
  const matches = (a: Anchor, scope: Element): Element[] => {
    const all = (sel: string) => Array.from(scope.querySelectorAll(sel)).filter(visible);
    if (a.help !== undefined) return all(`[data-help="${cssEsc(a.help)}"]`);
    if (a.attr !== undefined) {
      const i = a.attr.indexOf("=");
      return all(
        i < 0
          ? `[${a.attr.trim()}]`
          : `[${a.attr.slice(0, i).trim()}="${cssEsc(
              a.attr
                .slice(i + 1)
                .trim()
                .replace(/^["']|["']$/g, ""),
            )}"]`,
      );
    }
    if (a.css !== undefined) return all(a.css);
    if (a.label !== undefined) {
      const want = norm(a.label);
      const els = all("[aria-label],[title],[aria-labelledby]").filter((e) => {
        if (norm(e.getAttribute("aria-label")) === want || norm(e.getAttribute("title")) === want) return true;
        const ids = e.getAttribute("aria-labelledby");
        return (
          !!ids &&
          norm(
            ids
              .split(/\s+/)
              .map((id) => document.getElementById(id)?.textContent)
              .join(" "),
          ) === want
        );
      });
      // the outermost: a labelled panel, not the labelled list inside it with the same name
      return els.filter((e) => !els.some((o) => o !== e && o.contains(e)));
    }
    if (a.text !== undefined) {
      const want = norm(a.text);
      const els = all("*").filter(
        (e) =>
          !["SCRIPT", "STYLE", "svg"].includes(e.tagName) &&
          norm((e as HTMLElement).innerText ?? e.textContent) === want,
      );
      // the innermost element that holds the whole text
      return els.filter((e) => !els.some((o) => o !== e && e.contains(o)));
    }
    return [];
  };
  const lineBox = (a: Anchor, scope: Element): Found => {
    const [first, last] = Array.isArray(a.lines) ? a.lines : [a.lines!, a.lines!];
    const eds = Array.from(scope.querySelectorAll(".cm-editor")).filter(visible);
    if (eds.length !== 1)
      return {
        error: eds.length
          ? `${desc(a)}: ${eds.length} code editors are open; say which with in = { … }`
          : `${desc(a)}: no code editor is open`,
      };
    const ed = eds[0];
    const gut = new Map<number, Element>();
    for (const g of Array.from(ed.querySelectorAll(".cm-lineNumbers .cm-gutterElement"))) {
      const n = parseInt(g.textContent ?? "", 10);
      if (n > 0 && g.getBoundingClientRect().height > 0) gut.set(n, g);
    }
    const missing = [first, last].filter((n) => !gut.has(n));
    if (missing.length)
      return {
        error: `${desc(a)}: line ${missing[0]} is not in the editor (it has ${gut.size ? `${Math.min(...gut.keys())}–${Math.max(...gut.keys())}` : "none"} drawn)`,
      };
    const scroller = (ed.querySelector(".cm-scroller") ?? ed).getBoundingClientRect();
    if (scroll) {
      gut.get(first)!.scrollIntoView({ block: "center" });
      return { rect: [0, 0, 0, 0] };
    }
    const shown = [...gut]
      .filter(([, g]) => {
        const r = g.getBoundingClientRect();
        return r.top >= scroller.top - 1 && r.bottom <= scroller.bottom + 1;
      })
      .map(([n]) => n);
    if (!shown.includes(first) || !shown.includes(last))
      return {
        error: `${desc(a)}: the editor shows lines ${Math.min(...shown)}–${Math.max(...shown)}; add a step scroll = { lines = ${first} } first, or anchor fewer lines`,
      };
    const top = gut.get(first)!.getBoundingClientRect().top,
      bottom = gut.get(last)!.getBoundingClientRect().bottom;
    // the whole rows: from the line numbers to the end of the visible text area
    const gutters = (ed.querySelector(".cm-gutters") ?? ed.querySelector(".cm-content") ?? ed).getBoundingClientRect();
    const content = (ed.querySelector(".cm-content") ?? ed).getBoundingClientRect();
    const x0 = Math.max(gutters.left, scroller.left),
      x1 = Math.min(content.right, scroller.right);
    return { rect: [x0, top, x1 - x0, bottom - top] };
  };
  const one = (a: Anchor): { el?: Element; found: Found } => {
    let scope: Element = document.documentElement;
    if (a.in) {
      const s = one(a.in);
      if ("error" in s.found) return s;
      scope = s.el!;
    }
    if (a.lines !== undefined) return { found: lineBox(a, scope) };
    const els = matches(a, scope);
    if (els.length === 0) return { found: { error: `${desc(a)}: nothing visible matches` } };
    if (scroll && (a.nth !== undefined || els.length === 1)) {
      const el = els[(a.nth ?? 1) - 1];
      el?.scrollIntoView({ block: "center" });
    }
    if (a.nth !== undefined) {
      if (a.nth > els.length) return { found: { error: `${desc(a)}: asked for #${a.nth}, only ${els.length} match` } };
      const el = els[a.nth - 1];
      return { el, found: { rect: rectOf([el]) } };
    }
    if (els.length > 1) {
      const where = els
        .slice(0, 4)
        .map((e) => rectOf([e]).map(Math.round).join(","))
        .join("; ");
      return { found: { error: `${desc(a)}: ${els.length} elements match (at ${where}); add nth = 1… or in = { … }` } };
    }
    return { el: els[0], found: { rect: rectOf(els) } };
  };
  return anchors.map((a) => one(a).found);
}

/** A part of the page worth pointing at: the simplest anchor that names it alone, its box and its element's tag. `name`
 *  is what it is called where its anchor doesn't say that (a canvas's block, anchored by its id). */
export type Suggestion = { anchor: Anchor; rect: Rect; tag: string; name?: string };
export type Candidate = { anchors: Anchor[]; rect: Rect; tag: string; name?: string };

/**
 * Runs in the page. The elements worth pointing at (help ids, labelled controls and panels, buttons, tabs, rows,
 * a canvas's blocks), each with the anchors that could name it, simplest first. `suggestions` keeps, for each, the first anchor that
 * resolves to it alone: agents and the editor pick anchors from that list.
 */
export function candidatesInPage(): Candidate[] {
  const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
  const out: Candidate[] = [];
  const els = Array.from(
    document.querySelectorAll(
      "[data-help],[aria-label],[title],button,[role=tab],[role=button],a[href],h1,h2,h3,summary,label",
    ),
  );
  for (const e of els) {
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth)
      continue;
    if ((e as any).checkVisibility && !(e as any).checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      continue;
    const anchors: Anchor[] = [];
    const help = e.getAttribute("data-help");
    if (help) anchors.push({ help });
    // a block before its label, which says its value: a mark must stay when that changes
    const block = e.getAttribute("data-block");
    if (block) anchors.push({ attr: `data-block=${block}` });
    for (const l of [norm(e.getAttribute("aria-label")), norm(e.getAttribute("title"))])
      if (l && l.length <= 80) anchors.push({ label: l });
    const text = norm((e as HTMLElement).innerText);
    if (text && text.length <= 40) anchors.push({ text });
    // the same, inside the outermost labelled part around it (a panel), for text that shows in more than one place
    let scope: Element | null = null;
    for (let p = e.parentElement; p; p = p.parentElement) if (p.getAttribute("aria-label")) scope = p;
    const sl = scope && norm(scope.getAttribute("aria-label"));
    if (sl) for (const a of [...anchors]) if (!a.help) anchors.push({ ...a, in: { label: sl } });
    const name = block ? norm(e.getAttribute("aria-label")) : "";
    if (anchors.length)
      out.push({ anchors, rect: [r.x, r.y, r.width, r.height], tag: e.tagName.toLowerCase(), ...(name && { name }) });
  }
  return out;
}

/**
 * From the candidates and what their anchors resolved to (in the same order, flattened), for each candidate the first
 * anchor that names it alone, once each. Pure: a driver resolves in the page and calls this anywhere.
 */
export function suggestions(cands: Candidate[], found: Found[]): Suggestion[] {
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  let i = 0;
  for (const c of cands) {
    const res = found.slice(i, i + c.anchors.length);
    i += c.anchors.length;
    const j = res.findIndex((f) => "rect" in f && f.rect.every((v, k) => Math.abs(v - c.rect[k]) < 0.5));
    const key = j >= 0 ? anchorKey(c.anchors[j]) : "";
    if (j < 0 || seen.has(key)) continue;
    seen.add(key);
    const rect = c.rect.map((v) => Math.round(v * 10) / 10) as Rect;
    out.push({ anchor: c.anchors[j], rect, tag: c.tag, ...(c.name && { name: c.name }) });
  }
  return out;
}

/** In the page: what can be anchored there now (candidatesInPage, each kept with its first anchor that names it alone). */
export function suggestInPage(): Suggestion[] {
  const cands = candidatesInPage();
  return suggestions(cands, resolveInPage(cands.flatMap((c) => c.anchors)));
}

// ---- geometry: from a resolved box to where a mark goes ----

export function padRect(r: Rect, pad?: number | [number, number]): Rect {
  if (pad === undefined) return r;
  const [px, py] = typeof pad === "number" ? [pad, pad] : pad;
  return [r[0] - px, r[1] - py, r[2] + 2 * px, r[3] + 2 * py];
}

export function unionRect(rs: Rect[]): Rect {
  const x0 = Math.min(...rs.map((r) => r[0])),
    y0 = Math.min(...rs.map((r) => r[1]));
  const x1 = Math.max(...rs.map((r) => r[0] + r[2])),
    y1 = Math.max(...rs.map((r) => r[1] + r[3]));
  return [x0, y0, x1 - x0, y1 - y0];
}

/** A point on a box: its centre, the middle of a side, or a corner. */
export function placePoint(r: Rect, place: Place = "center"): Point {
  const [x, y, w, h] = r;
  const fx = place.includes("left") ? 0 : place.includes("right") ? 1 : 0.5;
  const fy = place.startsWith("top") ? 0 : place.startsWith("bottom") ? 1 : 0.5;
  return [x + w * fx, y + h * fy];
}

/** Where an arrow meets a box when no place is given: the middle of the side that faces `from`, `gap` out. */
export function facingPoint(r: Rect, from: Point, gap = 0): Point {
  const [x, y, w, h] = r;
  const cx = x + w / 2,
    cy = y + h / 2;
  const dx = (from[0] - cx) / (w / 2 || 1),
    dy = (from[1] - cy) / (h / 2 || 1);
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? [x - gap, cy] : [x + w + gap, cy];
  return dy < 0 ? [cx, y - gap] : [cx, y + h + gap];
}

export const round1 = (v: number) => Math.round(v * 10) / 10;
