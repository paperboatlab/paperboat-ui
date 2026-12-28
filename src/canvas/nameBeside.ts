// A block's name stands beside a wire at its bottom (#288): where a port there has a wire, the name steps right of the
// rightmost one, so that every wire can be followed whole. The block says where its name went, so that the other wires
// keep off it, and takes it into its own box, so that Fit view does.

import { useStore } from "@xyflow/react";
import { createContext, type RefObject, useContext, useLayoutEffect, useState } from "react";

/** How far right of the wire's middle the name starts. */
const BESIDE = 6;

/** Where a name beside a wire stands, from its block's top left, and how much wider than its own the box is by it. */
export type NameRoom = { x: number; y: number; width: number; height: number; wider: number };

/** Given by CanvasWires: where a block says its name went (null: nowhere). Without it a block's box stays its own. */
export const NameRoomContext = createContext<((id: string, room: NameRoom | null) => void) | null>(null);

/** The rooms as the blocks say them: the same map while nothing in it changed. */
export function nameRooms(
  rooms: ReadonlyMap<string, NameRoom>,
  [id, room]: readonly [string, NameRoom | null],
): ReadonlyMap<string, NameRoom> {
  const old = rooms.get(id);
  const same =
    old && room ? (Object.keys(room) as (keyof NameRoom)[]).every((key) => old[key] === room[key]) : !old && !room;
  if (same) return rooms;
  const next = new Map(rooms);
  if (room) next.set(id, room);
  else next.delete(id);
  return next;
}

/**
 * For the block `id`, whose bottom ports stand `x` from its plate's left edge. `shift` is how far its name moves from
 * under the plate's middle to stand beside the rightmost wired one (null: none is wired, it stays), and `wider` how much
 * the block's box grows to hold it.
 */
export function useNameBeside(
  id: string,
  ports: readonly { id: string; x: number }[],
  plate: RefObject<HTMLElement | null>,
  name: RefObject<HTMLElement | null>,
): { shift: number | null; wider: number } {
  const wire = useStore((st) => {
    let at: number | null = null;
    for (const p of ports)
      if (st.connectionLookup.has(`${id}-source-${p.id}`) || st.connectionLookup.has(`${id}-target-${p.id}`))
        at = Math.max(at ?? p.x, p.x);
    return at;
  });
  const say = useContext(NameRoomContext);
  const [across, setAcross] = useState(0); // the plate, as drawn
  const [wider, setWider] = useState(0);
  useLayoutEffect(() => {
    const [face, text] = [plate.current, name.current];
    if (wire === null || !face || !text) return;
    // offsets are the layout's own: neither the canvas's zoom nor the name's own move is in them
    const measure = () => {
      setAcross(face.offsetWidth);
      if (!say) return;
      const x = Math.round(face.offsetLeft + wire + BESIDE);
      const [width, height] = [text.offsetWidth + 1, text.offsetHeight]; // offsets are whole pixels, text isn't
      // the box without it is as wide as the wider of plate and name
      const more = Math.max(0, x + width - Math.max(face.offsetWidth, width));
      setWider(more);
      say(id, { x, y: text.offsetTop, width, height, wider: more });
    };
    measure();
    const seen = new ResizeObserver(measure); // renamed, a new value, its font loaded, a port more
    seen.observe(text);
    seen.observe(face);
    return () => {
      seen.disconnect();
      setWider(0);
      say?.(id, null);
    };
  }, [id, wire, say, plate, name]);
  return { shift: wire === null ? null : wire + BESIDE - across / 2, wider };
}
