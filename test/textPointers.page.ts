import "../src/tokens.css";
import "../src/people/textPointers.css";
import { textPointers } from "../src/people/textPointers.ts";

const viewport = document.createElement("div");
viewport.style.cssText = "height:380px; width:480px; overflow:auto";
const host = document.createElement("div");
host.style.cssText = "margin:0 40px;position:relative";
const layer = document.createElement("div");
layer.style.cssText = "position:absolute;inset:0;overflow:clip;pointer-events:none";
const content = document.createElement("div");
content.style.cssText = "font:14px/21px sans-serif;overflow-wrap:anywhere";
document.body.append(viewport);
viewport.append(host);
host.append(content, layer);
const render = textPointers(layer, content, { viewport });
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

function attached(label: Element, zoom: number, id: string, stage: string) {
  const dot = label.closest<HTMLElement>(".pb-text-pointer");
  if (!dot || dot.dataset.name !== label.textContent) throw Error("wrong owner");
  const box = label.getBoundingClientRect();
  const d = dot.getBoundingClientRect();
  const dx = Math.max(box.left - d.right, d.left - box.right, 0);
  const dy = Math.max(box.top - d.bottom, d.top - box.bottom, 0);
  if (!box.width || Math.hypot(dx, dy) > 2.5 * zoom)
    throw Error(
      "detached label " +
        JSON.stringify({
          id,
          stage,
          zoom,
          scale: (dot as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom,
          reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
          dot: d,
          name: box,
          dx,
          dy,
          motion: dot.style.transform,
          opacity: dot.style.opacity,
          trail: dot.firstElementChild?.getBoundingClientRect().width,
          offset: (label as HTMLElement).style.transform,
          fonts: document.fonts.status,
        }),
    );
  if (
    getComputedStyle(label).pointerEvents !== "none" ||
    label.contains(document.elementFromPoint(box.left + 2, box.top + 2))
  )
    throw Error("intercepts clicks");
  return box;
}

function overlaps(a: DOMRect, b: DOMRect) {
  return a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right;
}

function checkPeers(overlay: Element, boxes: DOMRect[], stage: string) {
  const dots = Array.from(overlay.querySelectorAll(".pb-text-pointer"), (el) => el.getBoundingClientRect());
  for (const [i, box] of boxes.entries()) {
    if (dots.some((d) => overlaps(box, d)) || boxes.some((b, j) => j !== i && overlaps(box, b)))
      throw Error("peer occlusion " + JSON.stringify({ stage, boxes, dots }));
  }
}

async function exercise(zoom: number, dense: boolean) {
  viewport.style.zoom = String(zoom);
  const section = document.createElement("div");
  section.style.paddingTop = dense ? "0" : "25px";
  const prefix = document.createTextNode("gliding gypsy ");
  const big = document.createElement("strong");
  big.style.fontSize = "23px";
  big.textContent = "type";
  section.append(prefix, big, " gravity picking grape ".repeat(6));
  const other = document.createElement("div");
  other.textContent = "gyp".repeat(90);
  content.replaceChildren(...Array.from({ length: 500 }, () => other.cloneNode(true)), section, other);
  viewport.scrollTop = section.offsetTop - (dense ? 150 : 60);
  const range = document.createRange();
  range.selectNodeContents(big);
  const bottom = range.getBoundingClientRect().bottom;
  const before = content.getBoundingClientRect();
  function show(pos: number) {
    range.setStart(prefix, pos);
    range.collapse(true);
    layer.replaceChildren();
    render([{ id: "a", name: "Mira", color: "blue", pos, edge: range.getBoundingClientRect() }]);
  }
  show(2);
  const label = document.querySelector<HTMLElement>(".pb-pointer-name");
  const dot = layer.querySelector<HTMLElement>(".pb-text-pointer");
  if (!label || !dot) throw Error("missing peer overlay");
  show(12);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const edge = range.getBoundingClientRect();
  const moved = dot.getBoundingClientRect();
  const instant = Math.abs(moved.left + moved.width / 2 - edge.left) < 1;
  let frames = 0;
  for (let i = 0; i < 24; i++) {
    await frame();
    attached(label, zoom, "a", `wrapped ${i}`);
    if (Math.abs(dot.getBoundingClientRect().top - bottom) > 1) throw Error("mixed-size baseline");
    frames++;
    if (reduced) break;
  }
  render([]);
  const after = content.getBoundingClientRect();
  return {
    frames,
    instant,
    unchanged: before.width === after.width && before.height === after.height,
    clean: !document.querySelector(".pb-pointer-name,.pb-text-pointer"),
  };
}

async function packedCode(zoom: number, contested = false) {
  const editor = document.createElement("div");
  editor.style.cssText = "position:relative;display:flex;width:450px;overflow:clip;font:13px/20px monospace";
  editor.style.zoom = String(zoom);
  const gutter = document.createElement("div");
  gutter.style.flex = "0 0 46px";
  const code = document.createElement("div");
  for (let i = 0; i < 12; i++) {
    const number = document.createElement("div");
    number.textContent = String(101 + i);
    gutter.append(number);
    const row = document.createElement("div");
    row.textContent = "glyphs".repeat(12);
    // Only the middle row has room for a horizontal name, never for two.
    if (contested && i === 5) row.textContent = row.textContent.slice(0, 46);
    code.append(row);
  }
  const overlay = layer.cloneNode(false) as HTMLElement;
  editor.append(gutter, code, overlay);
  document.body.prepend(editor);
  const draw = textPointers(overlay, code, { viewport: editor, gutter: () => gutter.getBoundingClientRect().right });
  const range = document.createRange();
  const point = (id: string, pos: number, row = 5) => {
    range.setStart(code.children[row].firstChild as Text, pos);
    range.collapse(true);
    return {
      id,
      name: id === "a" ? "Mira" : "Leo",
      color: id === "a" ? "blue" : "red",
      pos,
      edge: range.getBoundingClientRect(),
    };
  };
  let stage = "initial";
  const labels = () => {
    const boxes = Array.from(overlay.querySelectorAll(".pb-pointer-name"))
      .sort((a, b) => a.textContent!.localeCompare(b.textContent!))
      .map((el) => {
        const box = attached(el, zoom, el.textContent === "Mira" ? "a" : "b", stage);
        if (
          box.left < gutter.getBoundingClientRect().right - 0.1 ||
          box.right > editor.getBoundingClientRect().right + 0.1
        )
          throw Error("label escaped the editor");
        return box;
      });
    checkPeers(overlay, boxes, stage);
    return boxes.map((box) => [box.left, box.top]);
  };
  const before = code.getBoundingClientRect();
  try {
    const points = [point("a", 12), point("b", 31)];
    draw(points);
    const tops = labels();
    const initial = [...overlay.querySelectorAll(".pb-pointer-name")].map((el) => el.getBoundingClientRect().width);
    if (tops.length !== 2) throw Error("missing name");
    stage = "reorder";
    draw(points.reverse());
    if (String(tops) !== String(labels())) throw Error("reordered labels");
    draw([point("b", 12), point("a", 31)]);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dot = overlay.querySelector('.pb-text-pointer[data-name="Mira"]')!;
    const start = dot.getBoundingClientRect().left;
    for (let i = 0; i < 24; i++) {
      await frame();
      stage = `crossing ${i}, initial widths ${initial}`;
      if (labels().length !== 2) throw Error("lost name while crossing");
    }
    const moved = dot.getBoundingClientRect().left > start + 20;
    if (moved === reduced) throw Error("unexpected movement");
    stage = "departure";
    draw([point("b", 12)]);
    if (labels().length !== 1 || overlay.querySelector('[data-name="Mira"]')) throw Error("peer remained");
    if (contested) {
      // Even if no text-free slot is available both names stay attached.
      for (const number of gutter.children) number.textContent = "12345";
      stage = "same column";
      draw([point("b", 12), point("a", 12)]);
      await frame();
      if (labels().length !== 2) throw Error("missing name at the same column");
    } else {
      stage = "row change";
      draw([point("b", 12, 8)]);
      await frame();
      labels();
      const marker = overlay.querySelector(".pb-text-pointer")!.getBoundingClientRect();
      if (reduced && Math.abs(marker.top - point("b", 12, 8).edge.bottom) > 1) throw Error("wrong row");
    }
    draw([]);
    return (
      !overlay.childElementCount &&
      code.getBoundingClientRect().height === before.height &&
      code.getBoundingClientRect().width === before.width
    );
  } finally {
    draw([]);
    editor.remove();
  }
}

async function corner(zoom: number, reverse: boolean) {
  const editor = document.createElement("div");
  editor.style.cssText = "position:relative;width:320px;height:90px;overflow:clip";
  const code = document.createElement("div");
  const next = document.createElement("div");
  next.style.cssText = "position:absolute;top:85.375px;height:2px;width:100%";
  code.append(next);
  const overlay = layer.cloneNode(false) as HTMLElement;
  editor.append(code, overlay);
  document.body.prepend(editor);
  const draw = textPointers(overlay, code, { viewport: editor });
  try {
    for (const scale of [zoom, 1]) {
      editor.style.zoom = String(scale);
      const point = (id: string, name: string, x: number) => ({
        id,
        name,
        color: "blue",
        pos: x,
        edge: { left: x * scale, top: 66 * scale, bottom: 82 * scale },
      });
      const points = [point("a", "Ada", 284), point("b", "Mira", 316)];
      if (reverse) points.reverse();
      draw(points);
      const labels = Array.from(overlay.querySelectorAll<HTMLElement>(".pb-pointer-name"));
      if (labels.length !== 2) throw Error("missing peer");
      for (const label of labels) {
        label.style.boxSizing = "border-box";
        label.style.width = label.textContent === "Ada" ? "31px" : "34px";
        label.style.height = "13px";
      }
      draw(points);
      const stage = `corner reverse=${reverse}, zoom=${scale}`;
      const boxes = labels.map((el, i) => attached(el, scale, points[i].id, stage));
      checkPeers(overlay, boxes, stage);
      for (const b of boxes)
        if (b.left < 0 || b.top < 0 || b.right > 320 * scale + 0.1 || b.bottom > 90 * scale + 0.1)
          throw Error("clipped name");
      for (const [i, el] of labels.entries()) {
        const d = el.parentElement!.getBoundingClientRect();
        if (
          Math.abs(d.width / scale - 3.375) > 0.04 ||
          Math.abs(d.top / scale - 82) > 0.04 ||
          Math.abs((d.left + d.width / 2) / scale - points[i].pos) > 0.04
        )
          throw Error("wrong corner geometry");
      }
      // Reproduce a fallback font being replaced by a narrower face before
      // any new pointer message. Check the first layout and the settled one.
      const ada = points.findIndex((p) => p.id === "a");
      labels[ada].style.width = "28px";
      attached(labels[ada], scale, "a", "font swap");
      await frame();
      await frame();
      checkPeers(
        overlay,
        labels.map((el, i) => attached(el, scale, points[i].id, "font settled")),
        stage,
      );
      draw([points[1]]);
      await frame();
      if (overlay.childElementCount !== 1) throw Error("peer remained");
      attached(labels[1], scale, points[1].id, "departure");
    }
    return true;
  } finally {
    draw([]);
    editor.remove();
  }
}

function clipped(zoom: number) {
  viewport.style.zoom = String(zoom);
  const row = document.createElement("p");
  row.style.cssText = "margin:0;padding:367px 0 140px;font:14px/20px monospace";
  row.textContent = "glowing";
  content.replaceChildren(row);
  const range = document.createRange();
  range.setStart(row.firstChild as Text, 2);
  range.collapse(true);
  try {
    for (const offset of [32, 0, 32]) {
      viewport.scrollTop = offset;
      const bounds = viewport.getBoundingClientRect();
      const caret = range.getBoundingClientRect();
      // Pin the case to 369–385 even on systems with different font metrics.
      const edge = offset ? caret : new DOMRect(caret.left, bounds.top + 369 * zoom, 0, 16 * zoom);
      render([{ id: "a", name: "Mira", color: "blue", pos: 2, edge }]);
      if (!offset) {
        if ((edge.top + edge.bottom) / 2 >= bounds.bottom || edge.bottom <= bounds.bottom)
          throw Error("fixture misses the edge");
        if (document.querySelector(".pb-pointer-name,.pb-text-pointer,.pb-pointer-trail"))
          throw Error("orphaned marker at " + [(edge.top - bounds.top) / zoom, (edge.bottom - bounds.top) / zoom]);
      } else {
        const dot = layer.querySelector(".pb-text-pointer")?.getBoundingClientRect();
        if (!dot || Math.abs(dot.top - edge.bottom) > 1 || !document.querySelector(".pb-pointer-name:not([hidden])"))
          throw Error(
            "did not return " +
              JSON.stringify({
                dot,
                zoom,
                innerHeight,
                edge,
                bounds,
                offset,
                layer: layer.getBoundingClientRect(),
                scroll: viewport.scrollTop,
              }),
          );
      }
    }
    return true;
  } finally {
    render([]);
  }
}
Object.assign(window, {
  corner: (zoom: number) => corner(zoom, false),
  reversedCorner: (zoom: number) => corner(zoom, true),
  exercise,
  packedCode,
  contestedGap: (zoom: number) => packedCode(zoom, true),
  clipped,
});
