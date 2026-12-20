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
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const rects: DOMRect[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    range.selectNodeContents(node);
    rects.push(...range.getClientRects());
  }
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
  let frames = 0,
    linked = false;
  for (let i = 0; i < 24; i++) {
    await frame();
    const box = label.getBoundingClientRect();
    const d = dot.getBoundingClientRect();
    if (!box.width || !box.height || label.textContent !== "Mira") throw Error("missing name");
    if (
      rects.some((r) => r.width && r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom)
    )
      throw Error("name covers text");
    if (Math.abs(d.top - bottom) > 1) throw Error("mixed-size baseline");
    if (getComputedStyle(label).pointerEvents !== "none") throw Error("intercepts clicks");
    linked ||= !!dot.querySelector(".pb-pointer-link:not([hidden])");
    frames++;
    if (reduced) break;
  }
  render([]);
  const after = content.getBoundingClientRect();
  return {
    frames,
    linked,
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
  const labels = (winner = "Mira") => {
    const boxes = Array.from(overlay.querySelectorAll(".pb-pointer-name"))
      .sort((a, b) => a.textContent!.localeCompare(b.textContent!))
      .map((el) => {
        const box = el.getBoundingClientRect();
        if (!box.width) throw Error("missing name: " + el.textContent);
        if (contested && el.textContent === winner) {
          range.selectNodeContents(code.children[5]);
          if (box.left <= range.getBoundingClientRect().right || box.right > editor.getBoundingClientRect().right)
            throw Error("name missed the free end of the line");
          range.selectNodeContents(code.children[4]);
          if (box.top <= range.getBoundingClientRect().bottom) throw Error("covers the previous row");
          range.selectNodeContents(code.children[6]);
          if (box.bottom >= range.getBoundingClientRect().top) throw Error("covers the next row");
        } else {
          range.selectNodeContents(gutter.children[5].firstChild as Text);
          if (box.left <= range.getBoundingClientRect().right || box.right >= code.getBoundingClientRect().left)
            throw Error("overlap with a line number or code");
        }
        return box;
      });
    const [a, b] = boxes;
    if (b && a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right)
      throw Error("overlapping names at " + [a.top, b.top]);
    return boxes.map((box) => box.top);
  };
  const before = code.getBoundingClientRect();
  try {
    const points = [point("a", 12), point("b", 31)];
    draw(points);
    const tops = labels();
    if (tops.length !== 2 || overlay.querySelectorAll(".pb-pointer-link:not([hidden])").length !== 2)
      throw Error("missing linked name");
    draw(points.reverse());
    if (String(tops) !== String(labels())) throw Error("reordered labels");
    draw([point("b", 12), point("a", 31)]);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dot = overlay.querySelector('.pb-text-pointer[data-name="Mira"]')!;
    const start = dot.getBoundingClientRect().left;
    for (let i = 0; i < 24; i++) {
      await frame();
      if (String(tops) !== String(labels())) throw Error("unstable labels");
    }
    const moved = dot.getBoundingClientRect().left > start + 20;
    if (moved === reduced) throw Error("unexpected movement");
    draw([point("b", 12)]);
    if (labels("Leo").length !== 1 || overlay.querySelector('[data-name="Mira"]')) throw Error("peer remained");
    if (contested) {
      // Five-digit numbers exhaust the spare gutter width. Only the name
      // without a safe slot disappears, never its dot.
      for (const number of gutter.children) number.textContent = "12345";
      draw([point("b", 12), point("a", 31)]);
      if (
        overlay.querySelectorAll(".pb-text-pointer").length !== 2 ||
        overlay.querySelectorAll(".pb-pointer-name:not([hidden])").length !== 1 ||
        overlay.querySelector(".pb-pointer-name:not([hidden])")?.textContent !== "Mira" ||
        overlay.querySelector('[data-name="Leo"] .pb-pointer-link:not([hidden])')
      )
        throw Error("exhausted gutter");
    } else {
      draw([point("b", 12, 8)]);
      await frame();
      if (
        reduced &&
        Math.abs(
          labels()[0] +
            overlay.querySelector(".pb-pointer-name")!.getBoundingClientRect().height / 2 -
            point("b", 12, 8).edge.bottom,
        ) >
          5 * zoom
      )
        throw Error("wrong row");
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
        if (document.querySelector(".pb-pointer-name,.pb-text-pointer,.pb-pointer-link,.pb-pointer-trail"))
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
