import { Position } from "@xyflow/react";
import { Fragment, useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { matrixOf, matrixPeek } from "../values/matrix.ts";
import { isRef } from "./bindings.ts";
import { polynomial } from "./poly.ts";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { BlockIcon as Icon } from "./BlockIcon.tsx";
import { fitText, keyCap, portName, textWidth } from "./fit.ts";
import { useNameBeside } from "./nameBeside.ts";
import { useIntoView } from "./intoView.ts";
import { PlateValue } from "./PlateValue.tsx";
import { plateReading, plateValue } from "./plateValue.ts";
import { iconNodes, iconValid, isOn, plateSize } from "./icon.ts";
import {
  connectorHint,
  hasIconPorts,
  iconPortPoint,
  PLATE_BORDER,
  placeIconPorts,
  placePorts,
  portHint,
  portLabel,
  portOffset,
  sideLength,
  SIDES,
  signOf,
  type PortSides,
  type Side,
} from "./ports.ts";
import { usePortsMeasured } from "./portsMeasured.ts";
import type { BlockDef, Connectors, IconDef, ParamValue } from "./types.ts";
import { PortHandle } from "./wireSnap.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { minus, readNumber } from "../values/format.ts";

/** A block's sign: up to five letters at the full size, a longer one smaller (`fitText`). */
export function Glyph({ name }: { name: string }) {
  const { text, size } = fitText(name, GLYPH.room, GLYPH.size);
  return (
    <svg className="glyph" viewBox={`0 0 ${GLYPH.w} 30`} aria-hidden="true">
      <text
        x={GLYPH.w / 2}
        y={15 + size * 0.35}
        textAnchor="middle"
        style={size < GLYPH.size ? { fontSize: size } : undefined}
      >
        {text}
      </text>
    </svg>
  );
}
/** The sign's box, the part of it clear of the ports' dots, and its size (--size-lg). */
const GLYPH = { w: 54, room: 50, size: 17 };

/**
 * A block's sign on its card (`BlockCard`'s `glyph`): its drawing or its letters, faint between the ports' names. None
 * for a block whose plate shows a value: its card has the value in a field.
 */
export function CardSign({
  def,
  params,
  live,
}: {
  def: BlockDef;
  params: Record<string, ParamValue>;
  /** The block's latest value in a run, as `CompactBlock` has it. */
  live?: unknown;
}) {
  const view = def.view;
  if (view?.shows) return null;
  const fill = signWords(params, live);
  if (iconValid(view?.icon))
    return (
      <span className="card-drawing">
        <Icon icon={view.icon} type={def.type} fill={fill} on={isOn(live)} />
      </span>
    );
  return view?.glyph ? <Glyph name={fill(view.glyph)} /> : null;
}

/** The words of a plate's drawing: the block's params, and `{live}` its latest value in a run. */
const signWords = (params: Record<string, ParamValue>, live: unknown) => (text: string) =>
  captionValue(text, text.includes("{live}") ? { live: plateReading(live), ...params } : params);

/** A param as the caption shows it: a bound one by its variable's name or formula (#36). */
const show = (v: ParamValue | undefined) =>
  isRef(v)
    ? "var" in v
      ? v.var
      : `ƒ ${v.expr}`
    : typeof v === "number"
      ? minus(readNumber(v))
      : typeof v === "boolean"
        ? v
          ? "on"
          : "off"
        : String(v ?? "");

/**
 * The caption's value: `{k}` and `{min}…{max}` with the block's params filled in. `{den:poly}` reads
 * a param of coefficients as a polynomial, in the block's `domain` param (s or z) when it has one, and
 * `{key:key}` a key's code as its cap ("↑" for ArrowUp). Nothing at all while every param in it is empty.
 */
export function captionValue(template: string | undefined, params: Record<string, ParamValue>): string {
  if (!template) return "";
  const said: string[] = [];
  const text = template.replace(PARAM, (_, id: string, as?: string) => {
    const m = !as && matrixOf(params[id]);
    const v = m ? `[${m.length}×${m[0].length}]` : show(params[id]);
    const domain = typeof params.domain === "string" ? params.domain : "s";
    said.push(isRef(params[id]) || !as ? v : as === "poly" ? polynomial(v, domain) : keyCap(v));
    return said[said.length - 1];
  });
  return said.length && said.every((v) => !v) ? "" : text;
}
const PARAM = /\{(\w+)(?::(poly|key))?\}/g;

/** The caption's value beside a plate's name: nothing when a word of its sign is that value already, whole. */
export function plateCaption(def: BlockDef, params: Record<string, ParamValue>): string {
  const value = captionValue(def.view?.value, params);
  if (!value) return "";
  const fill = (t: string) => captionValue(t, params);
  const icon = def.view?.icon;
  const said = iconValid(icon)
    ? iconNodes(icon, def.type, fill)!.map((n) => n.text)
    : [fitText(fill(def.view?.glyph ?? ""), GLYPH.room, GLYPH.size).text];
  return said.includes(value) ? "" : value;
}

/** The first matrix the caption's value shows by its shape, for its hover. */
export function captionMatrix(
  template: string | undefined,
  params: Record<string, ParamValue>,
): number[][] | undefined {
  for (const [, id, as] of template?.matchAll(PARAM) ?? []) {
    const m = !as && matrixOf(params[id]);
    if (m) return m;
  }
  return undefined;
}

/**
 * A simple block as a small plate (#70): a glyph in a box at least 64×56, port dots 16px apart
 * (a side grows to fit them; from 4 on a side their names show inside, and the plate is wider by them),
 * and the block's name and main value as a caption, a long value cut (its hover has it whole); where a bottom port has a
 * wire, the caption stands right of it (#288). Double-click (or Enter) floats `card`, the block unfolded,
 * over the plate to inspect and edit it, its port body exactly on the plate's (the canvas moves to show it whole); it closes when the
 * block is deselected, on Escape or a press outside. A variable dragged from the sheet binds on
 * the plate (`dropTake`): taken as is, or the card opens so one of its fields takes it.
 * `word` is what is happening to it (queued, running, cached, failed), said in words and in the outline.
 */
export function CompactBlock({
  id,
  def,
  sides,
  params,
  selected,
  commented,
  word,
  progress,
  card,
  dropTake,
  onTake,
  connectors,
  live,
  art,
  problem,
}: {
  id: string;
  def: BlockDef;
  sides?: PortSides;
  params: Record<string, ParamValue>;
  selected: boolean;
  commented?: boolean;
  word?: "queued" | "running" | "cached" | "failed";
  progress?: number;
  /** The block unfolded, floated over the plate on double-click; none: the plate doesn't open. */
  card?: ReactNode;
  /** What the plate does with what is dragged over it: "take" it as is (`onTake`), "open" the card for a field in it, or nothing. */
  dropTake?: (e: DragEvent) => "take" | "open" | null;
  onTake?: (e: DragEvent) => void;
  /** The block's latest value in a run: an icon's `{live}`, and its primitives drawn `when` it is on or off. */
  live?: unknown;
  /** The catalog's connector classes, for `view.icon.ports`. */
  connectors?: Connectors;
  /** The app's own drawing of the icon, in place of `view.icon`'s token art; the icon still sizes the plate and places its ports. */
  art?: ReactNode;
  /** Why it can't run as it is, in a sentence said under its name, its outline red. */
  problem?: string;
}) {
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selected) setOpen(false);
  }, [selected]);
  useDismiss(root, () => setOpen(false), { enabled: open });
  useIntoView(root, open);

  const placedPorts = placePorts(def, sides);
  // the value the plate says itself (`view.shows`, or its sign): the caption has only what the plate left out
  const held = def.params.find((p) => p.id === def.view?.shows);
  const face =
    held &&
    plateValue(
      held,
      params[held.id],
      SIDES.filter((side) => placedPorts[side].length),
    );
  const whole = face?.text ?? captionValue(def.view?.value, params);
  const value = face ? (face.short ? whole : "") : art ? whole : plateCaption(def, params);
  const matrix = captionMatrix(def.view?.value, params);
  const peekId = useId();
  const problemId = useId();
  const glyphName = def.view?.glyph ? captionValue(def.view.glyph, params) : "const";
  const icon = iconValid(def.view?.icon) ? def.view?.icon : undefined; // else the plain plate
  // Inside the 1px border: 54 tall and 62 wide at least, longer as a side's ports need.
  const most = (a: Side, b: Side) => Math.max(placedPorts[a].length, placedPorts[b].length);
  const least = icon ? plateSize(icon) : { w: 64, h: 56 }; // an icon's own size, else the plain plate's
  // What a dot says inside the plate: its sign (Sum's + and −), else from 4 ports on a side its name.
  const says = (side: Side) => {
    const named = (side === "left" || side === "right") && placedPorts[side].length >= 4;
    return placedPorts[side].map(({ port, dir }) => {
      const sign = dir === "in" ? signOf(def, params, def.inputs.indexOf(port)) : "";
      return sign ? { sign } : { sign: named ? portName(port.id) : "", name: named };
    });
  };
  const labels = { left: says("left"), right: says("right"), top: says("top"), bottom: says("bottom") };
  // The plate is wider by its names, so the drawing stays between them.
  const wide = (name: string) => Math.ceil(textWidth(name, 12.5)) + 2;
  const room = (side: "left" | "right") =>
    hasIconPorts(icon) ? 0 : Math.max(0, ...labels[side].map((l) => (l.name ? wide(l.sign) : 0)));
  const before = room("left"),
    after = room("right");
  // An icon with ports of its own places them itself, and only names that would meet across it make it wider; else
  // the plate grows to fit its ports.
  const named = (side: "left" | "right") =>
    icon?.names
      ? Math.max(
          0,
          ...placeIconPorts(icon, params).map((p) =>
            p.port.side === side && !p.hidden ? wide(portName(p.port.id)) : 0,
          ),
        )
      : 0;
  const size = hasIconPorts(icon)
    ? { w: Math.max(least.w, Math.ceil((named("left") + named("right") + NAMES_APART) / 8) * 8), h: least.h }
    : {
        w: Math.max(sideLength(most("top", "bottom"), 0) + 2, Math.ceil((least.w + before + after) / 8) * 8),
        h: sideLength(most("left", "right"), least.h - 2) + 2,
      };
  const along = { v: size.h - 2, h: size.w - 2 };
  const drawing = face ? (
    <PlateValue value={face} />
  ) : icon && art ? (
    art
  ) : icon ? (
    <Icon icon={icon} type={def.type} fill={signWords(params, live)} on={isOn(live)} />
  ) : (
    <Glyph name={glyphName} />
  );
  // where every port is: React Flow measures the ports again only when a plate changes size, so a square plate
  // turned or flipped in place (or a port moved to another side) must say so, or its wires and a dragged wire's
  // snap keep the old places
  const layout = hasIconPorts(icon)
    ? placeIconPorts(icon!, params)
        .map((p) => `${p.port.id}:${p.port.side}:${p.at}:${p.hidden}`)
        .join()
    : SIDES.map((side) => `${side}:${placedPorts[side].map((e) => e.port.id).join("+")}`).join();
  usePortsMeasured(id, `${size.w}x${size.h} ${layout}`);
  const plate = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const bottom = hasIconPorts(icon)
    ? placeIconPorts(icon!, params)
        .filter((p) => p.port.side === "bottom")
        .map((p) => ({ id: p.port.id, x: iconPortPoint(size, "bottom", p.at).x }))
    : placedPorts.bottom.map((e, i) => ({
        id: e.port.id,
        x: PLATE_BORDER + portOffset(placedPorts.bottom.length, i, along.h),
      }));
  const { shift, wider } = useNameBeside(id, bottom, plate, caption);
  return (
    <div
      ref={root}
      className={[
        "compact-block",
        `kind-${def.kind}`,
        selected && "selected",
        commented && "commented",
        word && word,
        problem && "problem",
        open && "open",
        over && "drop-on",
        shift !== null && "name-beside",
      ]
        .filter(Boolean)
        .join(" ")}
      style={wider ? { paddingRight: wider } : undefined}
      onDoubleClick={() => card && setOpen(true)}
      onDragOver={(e) => {
        const take = dropTake?.(e);
        if (take === "open" && card) setOpen(true);
        if (take !== "take") return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (dropTake?.(e) !== "take") return;
        e.preventDefault();
        e.stopPropagation();
        onTake?.(e);
      }}
    >
      <div
        ref={plate}
        className="plate"
        // what a screenshot's mark holds on to: the plate's own name says the value, which changes
        data-block={id}
        role="button"
        tabIndex={0}
        aria-expanded={card ? open : undefined}
        aria-label={`${def.label} ${whole}`.trim()}
        aria-describedby={
          [problem && problemId, face?.kind === "shape" && peekId].filter(Boolean).join(" ") || undefined
        }
        style={{ width: size.w, height: size.h }}
        title={card ? "Double-click to inspect and edit" : undefined}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if ((e.key === "Enter" || e.key === " ") && card) setOpen(!open);
        }}
      >
        {before === after ? drawing : <div style={{ translate: `${(before - after) / 2}px` }}>{drawing}</div>}
        {hasIconPorts(icon) ? (
          <IconPorts icon={icon!} size={size} params={params} connectors={connectors} />
        ) : (
          <>
            {SIDES.map((side) => {
              const list = placedPorts[side];
              const isVert = side === "left" || side === "right";
              return (
                <Fragment key={side}>
                  {list.map((e, i) => {
                    const coord = `${portOffset(list.length, i, isVert ? along.v : along.h)}px`;
                    const { sign } = labels[side][i];
                    const signStyle =
                      side === "left"
                        ? { left: 6, top: coord, transform: "translateY(-50%)" }
                        : side === "right"
                          ? { right: 6, top: coord, transform: "translateY(-50%)" }
                          : side === "top"
                            ? { top: 6, left: coord, transform: "translateX(-50%)" }
                            : { bottom: 6, left: coord, transform: "translateX(-50%)" };
                    return (
                      <Fragment key={e.port.id}>
                        <PortHandle
                          type={e.dir === "in" ? "target" : "source"}
                          position={SIDE_POSITION[side]}
                          id={e.port.id}
                          top={isVert ? coord : undefined}
                          left={!isVert ? coord : undefined}
                          label={portLabel(e.port)}
                          title={portHint(e.port)}
                          className={`t-${e.port.type}${e.port.stand_in ? " stand-in" : ""}`}
                        />
                        {sign && (
                          <span className="plate-sign" style={signStyle} aria-hidden="true">
                            {sign}
                          </span>
                        )}
                      </Fragment>
                    );
                  })}
                </Fragment>
              );
            })}
          </>
        )}
        {face?.kind === "shape" && <MatrixPeek id={peekId} cells={face.rows} />}
        {word === "running" && progress !== undefined && progress < 1 && (
          <i className="plate-prog" style={{ width: `${progress * 100}%` }} />
        )}
      </div>
      <div
        ref={caption}
        className="plate-cap"
        // from under the plate's middle to right of the wire; moved, not laid out, so that no port moves with it
        style={shift === null ? undefined : { translate: `calc(50% + ${shift}px) 0` }}
      >
        <span className={word ? `cap-${word}` : undefined}>
          {word === "running" && <Spinner size={10} />}
          {word ?? def.label}
        </span>
        {value && (
          <span className="plate-val" title={matrix ? undefined : value} aria-describedby={matrix ? peekId : undefined}>
            <span className="plate-val-text">{value}</span>
            {matrix && <MatrixPeek id={peekId} cells={matrix} />}
          </span>
        )}
      </div>
      {problem && (
        <div id={problemId} className="plate-problem">
          {problem}
        </div>
      )}
      {open && card && (
        <div
          className="block-float nodrag nowheel"
          style={{ left: `calc(50% - ${(size.w + wider) / 2}px)` }}
          aria-label={`${def.label} ${id}`}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {card}
        </div>
      )}
    </div>
  );
}

/** The room between the names on the two sides of an icon's plate: their dots' margins and a gap. */
const NAMES_APART = 28;

const SIDE_POSITION = {
  left: Position.Left,
  right: Position.Right,
  top: Position.Top,
  bottom: Position.Bottom,
} as const;

/**
 * An icon's connector ports (§4): a handle per port in the connector's shape and size, at `side`
 * and `at`. An acausal port has no direction, so it carries a source and a target handle in one
 * place and a wire starts or ends there either way. A port hidden by its `if` keeps an invisible
 * handle so its wires stay; no new wire starts or ends there.
 */
function IconPorts({
  icon,
  size,
  params,
  connectors,
}: {
  icon: IconDef;
  size: { w: number; h: number };
  params: Record<string, ParamValue>;
  connectors?: Connectors;
}) {
  return (
    <>
      {placeIconPorts(icon, params).map(({ port, at, hidden, count }) => {
        const c = connectors?.[port.class];
        // along its side at iconPortPoint; its side's class puts it on that edge (React Flow's handle-<side>)
        const { x, y } = iconPortPoint(size, port.side, at);
        const along =
          port.side === "left" || port.side === "right"
            ? { top: `${y - PLATE_BORDER}px` }
            : { left: `${x - PLATE_BORDER}px` };
        const fill = (port.variant ?? c?.alt) === "filled" ? "filled" : "hollow"; // a port's own variant wins over the class's look
        const look = `ip ip-${c?.handle ?? "circle"} ip-${c?.size ?? 8} ip-${fill} k-${c?.kind ?? "output"}${hidden ? " ip-hidden" : ""}`;
        const title = connectorHint(port.id, c);
        const kinds: ("source" | "target")[] =
          !c || c.kind === "acausal" ? ["source", "target"] : c.kind === "output" ? ["source"] : ["target"];
        return (
          <Fragment key={port.id}>
            {kinds.map((type) => (
              <PortHandle
                key={type}
                type={type}
                position={SIDE_POSITION[port.side]}
                id={port.id}
                {...along}
                label={hidden ? undefined : port.id}
                title={title}
                className={look}
                color={c?.color}
                closed={hidden}
              />
            ))}
            {icon.names && !hidden && (port.side === "left" || port.side === "right") && (
              <span
                className="plate-sign"
                style={{ [port.side]: 6, ...along, transform: "translateY(-50%)" }}
                aria-hidden="true"
              >
                {portName(port.id)}
              </span>
            )}
            {count !== undefined && !hidden && (
              <span className={`ip-count side-${port.side}`} style={along} aria-hidden="true">
                {count}
              </span>
            )}
          </Fragment>
        );
      })}
    </>
  );
}

/** A matrix caption's values, on hover or with the plate focused: at most PEEK_MAX rows and columns, numbers short. */
function MatrixPeek({ id, cells }: { id: string; cells: number[][] }) {
  const shown = matrixPeek(cells);
  return (
    <span
      id={id}
      role="tooltip"
      className="plate-peek"
      style={{ gridTemplateColumns: `repeat(${shown[0].length}, auto)` }}
    >
      {shown.flatMap((row, i) => row.map((v, j) => <span key={`${i}-${j}`}>{v}</span>))}
    </span>
  );
}
