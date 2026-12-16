// The pictures of General › Other apps: what a click on another app's file does, and where that app opens. Drawn like
// the Theme cards (64 × 44, the same window) in the tokens of the theme that shows; a round mark is this app, a square
// one in the accent is the other app: its file, its window, its key. Paperboat designer's drawing; openArt.css moves it.
import { useId } from "react";

export type OpenArtKind = "preview" | "straight" | "morph" | "window";

const edge = { stroke: "var(--pb-oa-line)", strokeWidth: 0.5 };
const Card = (p: { x: number; y: number; w: number; h: number; fill?: string }) => (
  <rect x={p.x} y={p.y} width={p.w} height={p.h} rx="1.5" fill={p.fill ?? "var(--pb-oa-card)"} {...edge} />
);
const Line = ({ x, y, w, c = "var(--pb-oa-soft)" }: { x: number; y: number; w: number; c?: string }) => (
  <rect x={x} y={y} width={w} height="1.3" rx=".4" fill={c} />
);

/** This app: its round mark, its files (the third is the other app's), its own work. */
function Here() {
  return (
    <g>
      <rect x=".25" y=".25" width="63.5" height="43.5" rx="2.5" fill="var(--pb-oa-ground)" {...edge} />
      <Card x={4} y={4} w={56} h={7} />
      <circle cx="8.4" cy="7.5" r="1.7" fill="var(--pb-oa-ink)" />
      <Line x={12} y={6.9} w={9} c="var(--pb-oa-ink)" />
      <Card x={4} y={14} w={17} h={26} />
      <Card x={24} y={14} w={36} h={26} />
      <rect className="pb-oa-row" x="5.2" y="25.1" width="14.6" height="4.6" rx="1" fill="var(--pb-oa-tint)" />
      {[18, 22.4, 31.2].map((y, i) => (
        <g key={y}>
          <circle cx="7.6" cy={y + 0.65} r=".8" fill="var(--pb-oa-soft)" />
          <Line x={10} y={y} w={[7, 5.5, 6.5][i]} />
        </g>
      ))}
      <rect x="6.7" y="26.6" width="1.8" height="1.8" fill="var(--accent)" />
      <Line x={10} y={26.8} w={7.5} c="var(--pb-oa-ink)" />
      <path d="M29 31c4-9 7-9 12-3s8 0 14-5" fill="none" stroke="var(--pb-oa-soft)" strokeWidth=".9" />
    </g>
  );
}
/** The other app: the accent's tint, its square mark, the file open in it. */
function There() {
  return (
    <g>
      <rect x=".25" y=".25" width="63.5" height="43.5" rx="2.5" fill="var(--pb-oa-ground)" />
      <rect
        x=".25"
        y=".25"
        width="63.5"
        height="43.5"
        rx="2.5"
        fill="var(--pb-oa-tint)"
        stroke="var(--pb-oa-edge)"
        strokeWidth=".6"
      />
      <Card x={4} y={4} w={56} h={7} fill="var(--pb-oa-theirs)" />
      <rect x="6.7" y="5.8" width="3.4" height="3.4" rx=".4" fill="var(--accent)" />
      <Line x={12} y={6.9} w={9} c="var(--pb-oa-ink)" />
      <Card x={4} y={14} w={40} h={26} fill="var(--pb-oa-theirs)" />
      <Card x={47} y={14} w={13} h={26} fill="var(--pb-oa-theirs)" />
      <Line x={8} y={18} w={17} c="var(--accent)" />
      <Line x={8} y={22.4} w={28} />
      <Line x={8} y={26.8} w={23} />
      <Line x={8} y={31.2} w={26} />
    </g>
  );
}
const Pointer = () => (
  <g className="pb-oa-pointer">
    <circle className="pb-oa-ring" cx="14.5" cy="28" r="3.4" fill="none" stroke="var(--accent)" strokeWidth=".8" />
    <path
      d="M14.5 28v7.6l1.9-1.7 1.3 2.9 1.5-.7-1.3-2.8 2.5-.2z"
      fill="var(--pb-oa-ink)"
      stroke="var(--pb-oa-card)"
      strokeWidth=".6"
    />
  </g>
);

/** One picture, a still until its card runs it (openArt.css). */
export function OpenArt({ kind, width = 112 }: { kind: OpenArtKind; width?: number }) {
  const half = useId();
  return (
    <svg
      className={`thumb pb-open-art pb-oa-${kind}`}
      viewBox="0 0 64 44"
      width={width}
      height={(width * 44) / 64}
      aria-hidden="true"
    >
      {(kind === "morph" || kind === "window") && <rect width="64" height="44" fill="var(--pb-oa-desk)" />}
      {kind === "preview" && (
        <>
          <Here />
          <g className="pb-oa-float">
            <rect
              x="25.5"
              y="16"
              width="33"
              height="22"
              rx="2"
              fill="var(--pb-oa-paper)"
              stroke="var(--pb-oa-edge)"
              strokeWidth=".7"
            />
            <rect x="28" y="18.6" width="2" height="2" fill="var(--accent)" />
            <Line x={31.5} y={18.9} w={8} c="var(--pb-oa-ink)" />
            <rect x="47" y="17.9" width="9" height="3.4" rx="1" fill="var(--accent)" />
            <path d="M25.5 23.2h33" {...edge} />
            <Line x={28} y={26} w={19} />
            <Line x={28} y={29.6} w={24} />
            <Line x={28} y={33.2} w={15} />
          </g>
          <Pointer />
        </>
      )}
      {kind === "straight" && (
        <>
          <Here />
          <g className="pb-oa-grow">
            <There />
          </g>
          <Pointer />
        </>
      )}
      {kind === "morph" && (
        <g transform="translate(8 5.5) scale(.75)">
          <Here />
          <clipPath id={`${half}w`}>
            <rect width="64" height="44" rx="2.5" />
          </clipPath>
          <clipPath id={half}>
            <path className="pb-oa-wipe" d="M64 0V44H0z M64 0h90v44H64z" />
          </clipPath>
          <g clipPath={`url(#${half})`}>
            <There />
          </g>
          <g clipPath={`url(#${half}w)`}>
            <path className="pb-oa-wipe" d="M64 0L0 44" stroke="var(--accent)" strokeWidth="1" />
          </g>
        </g>
      )}
      {kind === "window" && (
        <>
          <g transform="translate(4 4) scale(.6)">
            <Here />
          </g>
          <g className="pb-oa-second">
            <g transform="translate(22 14) scale(.6)">
              <There />
            </g>
          </g>
        </>
      )}
    </svg>
  );
}
