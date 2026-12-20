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

function attached(label: Element, zoom: number) {
  const dot = label.closest<HTMLElement>(".pb-text-pointer");
  if (!dot || dot.dataset.name !== label.textContent) throw Error("wrong owner");
  const box = label.getBoundingClientRect();
  const d = dot.getBoundingClientRect();
  const dx = Math.max(box.left - d.right, d.left - box.right, 0);
  const dy = Math.max(box.top - d.bottom, d.top - box.bottom, 0);
  if (!box.width || Math.hypot(dx, dy) > 2.5 * zoom) throw Error("detached label");
  if (
    getComputedStyle(label).pointerEvents !== "none" ||
    label.contains(document.elementFromPoint(box.left + 2, box.top + 2))
  )
    throw Error("intercepts clicks");
  return box;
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
    attached(label, zoom);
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
  const labels = () => {
    const boxes = Array.from(overlay.querySelectorAll(".pb-pointer-name"))
      .sort((a, b) => a.textContent!.localeCompare(b.textContent!))
      .map((el) => {
        const box = attached(el, zoom);
        if (
          box.left < gutter.getBoundingClientRect().right - 0.1 ||
          box.right > editor.getBoundingClientRect().right + 0.1
        )
          throw Error("label escaped the editor");
        return box;
      });
    const [a, b] = boxes;
    if (b && a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right)
      throw Error("overlapping names at " + [a.top, b.top]);
    return boxes.map((box) => [box.left, box.top]);
  };
  const before = code.getBoundingClientRect();
  try {
    const points = [point("a", 12), point("b", 31)];
    draw(points);
    const tops = labels();
    if (tops.length !== 2) throw Error("missing name");
    draw(points.reverse());
    if (String(tops) !== String(labels())) throw Error("reordered labels");
    draw([point("b", 12), point("a", 31)]);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dot = overlay.querySelector('.pb-text-pointer[data-name="Mira"]')!;
    const start = dot.getBoundingClientRect().left;
    for (let i = 0; i < 24; i++) {
      await frame();
      if (labels().length !== 2) throw Error("lost name while crossing");
    }
    const moved = dot.getBoundingClientRect().left > start + 20;
    if (moved === reduced) throw Error("unexpected movement");
    draw([point("b", 12)]);
    if (labels().length !== 1 || overlay.querySelector('[data-name="Mira"]')) throw Error("peer remained");
    if (contested) {
      // Even if no text-free slot is available both names stay attached.
      for (const number of gutter.children) number.textContent = "12345";
      draw([point("b", 12), point("a", 12)]);
      await frame();
      if (labels().length !== 2) throw Error("missing name at the same column");
    } else {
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
          throw Error("did not return");
      }
    }
    return true;
  } finally {
    render([]);
  }
}
Object.assign(window, { exercise, packedCode, contestedGap: (zoom: number) => packedCode(zoom, true), clipped });
