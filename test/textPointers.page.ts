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

function packedCode() {
  const editor = document.createElement("div");
  editor.style.cssText = "position:relative;display:flex;width:450px;overflow:clip;font:14px/20px monospace";
  const gutter = document.createElement("div");
  gutter.style.flex = "0 0 46px";
  const code = document.createElement("div");
  for (let i = 0; i < 12; i++) {
    const number = document.createElement("div");
    number.textContent = String(101 + i);
    gutter.append(number);
    const row = document.createElement("div");
    row.textContent = "glyphs".repeat(12);
    code.append(row);
  }
  const overlay = layer.cloneNode(false) as HTMLElement;
  editor.append(gutter, code, overlay);
  document.body.prepend(editor);
  const draw = textPointers(overlay, code, { viewport: editor, gutter: () => gutter.getBoundingClientRect().right });
  const range = document.createRange();
  for (const index of [3, 8]) {
    range.setStart(code.children[index].firstChild as Text, 31);
    range.collapse(true);
    const edge = range.getBoundingClientRect();
    draw([{ id: "a", name: "Mira", color: "blue", pos: index, edge }]);
    const badge = overlay.querySelector(".pb-pointer-name")?.getBoundingClientRect();
    if (!badge?.width || !overlay.querySelector(".pb-pointer-link:not([hidden])")) throw Error("missing linked name");
    range.selectNodeContents(gutter.children[index].firstChild as Text);
    if (badge.left <= range.getBoundingClientRect().right || badge.right >= code.getBoundingClientRect().left)
      throw Error("covers a line number or code");
    if (Math.abs(badge.top + badge.height / 2 - edge.bottom) > 5) throw Error("does not follow the row");
  }
  draw([]);
  editor.remove();
  return true;
}

Object.assign(window, { exercise, packedCode });
