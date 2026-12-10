import type { ReactNode } from "react";

import type { OccasionDesign, OrnamentKind } from "@/lib/occasion-designs";

/**
 * Decorations drawn around a card's edges, one per kind of occasion. They are plain SVG in a
 * 300 × 400 box (the card's 3:4 shape), colored from the design, so one drawing serves every
 * palette. They are decorative only, hidden from assistive technology.
 */
export function Ornament({ design }: { design: OccasionDesign }) {
  const draw = DRAWINGS[design.ornament];
  return (
    <svg
      aria-hidden
      viewBox="0 0 300 400"
      className="pointer-events-none absolute inset-0 size-full"
      fill="none"
    >
      {draw(design.accent, design.accent2)}
    </svg>
  );
}

const HEART = "M0,-3 C-5,-9 -12,-2 0,8 C12,-2 5,-9 0,-3Z";
const LEAF = "M0,0 C6,-8 18,-8 24,0 C18,8 6,8 0,0Z";
const STAR = "M0,-8 L2,-2 L8,0 L2,2 L0,8 L-2,2 L-8,0 L-2,-2Z";

/** Places copies of a shape: [x, y, scale, rotation]. */
function scatter(shape: string, color: string, spots: number[][], opacity = 1): ReactNode {
  return spots.map(([x = 0, y = 0, scale = 1, rotate = 0]) => (
    <path
      key={`${x}-${y}`}
      d={shape}
      fill={color}
      opacity={opacity}
      transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}
    />
  ));
}

function balloon(x: number, y: number, color: string, tilt: number): ReactNode {
  return (
    <g key={`${x}-${y}`} transform={`rotate(${tilt} ${x} ${y})`}>
      <path
        d={`M${x},${y + 22} q-6,18 4,32 q8,12 -2,26`}
        stroke={color}
        strokeWidth="1"
        opacity="0.6"
      />
      <ellipse cx={x} cy={y} rx="15" ry="19" fill={color} />
      <ellipse cx={x - 5} cy={y - 7} rx="3.5" ry="6" fill="#fff" opacity="0.45" />
      <path d={`M${x - 3},${y + 19} l3,4 l3,-4Z`} fill={color} />
    </g>
  );
}

function burst(x: number, y: number, radius: number, color: string): ReactNode {
  const rays = Array.from({ length: 16 }, (_, index) => {
    const angle = (index / 16) * Math.PI * 2;
    const inner = radius * 0.35;
    return (
      <line
        key={index}
        x1={x + Math.cos(angle) * inner}
        y1={y + Math.sin(angle) * inner}
        x2={x + Math.cos(angle) * radius}
        y2={y + Math.sin(angle) * radius}
        stroke={color}
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    );
  });
  return <g key={`${x}-${y}`}>{rays}</g>;
}

function snowflake(x: number, y: number, size: number, color: string): ReactNode {
  return (
    <g key={`${x}-${y}`} stroke={color} strokeWidth="1" strokeLinecap="round" opacity="0.7">
      {[0, 60, 120].map((angle) => (
        <line
          key={angle}
          x1={x - size}
          y1={y}
          x2={x + size}
          y2={y}
          transform={`rotate(${angle} ${x} ${y})`}
        />
      ))}
    </g>
  );
}

function flower(x: number, y: number, petal: string, center: string, size = 1): ReactNode {
  return (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${size})`}>
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse
          key={angle}
          cx="0"
          cy="-8"
          rx="5"
          ry="8"
          fill={petal}
          transform={`rotate(${angle})`}
        />
      ))}
      <circle r="4" fill={center} />
    </g>
  );
}

function sprig(x: number, y: number, color: string, flip = false): ReactNode {
  const leaves = [0, 1, 2, 3, 4].map((index) => (
    <path
      key={index}
      d={LEAF}
      fill={color}
      opacity="0.85"
      transform={`translate(${index * 14} ${-index * 3}) rotate(${index % 2 ? 35 : -35}) scale(0.55)`}
    />
  ));
  return (
    <g
      key={`${x}-${y}-${flip ? "left" : "right"}`}
      transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}
    >
      <path d="M0,0 C20,-4 45,-10 70,-16" stroke={color} strokeWidth="1" />
      {leaves}
    </g>
  );
}

const DRAWINGS: Record<OrnamentKind, (accent: string, accent2: string) => ReactNode> = {
  balloons: (accent, accent2) => (
    <>
      {balloon(38, 48, accent, -10)}
      {balloon(66, 36, accent2, 6)}
      {balloon(246, 40, accent2, -6)}
      {balloon(272, 56, accent, 10)}
      {scatter(
        "M-3,-3h6v6h-6Z",
        accent,
        [
          [40, 330, 1, 20],
          [260, 300, 1, 45],
          [150, 372, 0.8, 10],
          [90, 360, 1, 60],
        ],
        0.7,
      )}
      {scatter(
        "M-3,-3h6v6h-6Z",
        accent2,
        [
          [22, 280, 1, 30],
          [282, 350, 0.9, 15],
          [210, 370, 1, 70],
          [120, 24, 0.8, 40],
        ],
        0.8,
      )}
    </>
  ),
  sprig: (accent) => (
    <>
      <rect x="14" y="14" width="272" height="372" rx="4" stroke={accent} strokeWidth="1" />
      <rect x="20" y="20" width="260" height="360" rx="2" stroke={accent} strokeWidth="0.5" />
      {sprig(150, 66, accent)}
      {sprig(150, 66, accent, true)}
      <circle cx="150" cy="66" r="2.5" fill={accent} />
    </>
  ),
  hearts: (accent, accent2) => (
    <>
      <path d="M20,30 Q150,70 280,30" stroke={accent} strokeWidth="0.8" />
      {scatter(HEART, accent, [
        [60, 44, 0.9],
        [105, 54, 0.7],
        [150, 57, 1],
        [195, 54, 0.7],
        [240, 44, 0.9],
      ])}
      {scatter(
        HEART,
        accent2,
        [
          [40, 360, 0.8, -15],
          [260, 360, 0.8, 15],
          [150, 375, 0.6],
        ],
        0.8,
      )}
    </>
  ),
  leaves: (accent, accent2) => (
    <>
      {scatter(
        LEAF,
        accent,
        [
          [10, 30, 1.6, 20],
          [20, 60, 1.2, 50],
          [45, 18, 1.2, -10],
          [255, 370, 1.6, 200],
          [250, 340, 1.2, 230],
          [230, 385, 1.2, 170],
        ],
        0.85,
      )}
      {scatter(
        LEAF,
        accent2,
        [
          [30, 42, 0.9, 80],
          [262, 356, 0.9, 260],
        ],
        0.9,
      )}
    </>
  ),
  fireworks: (accent, accent2) => (
    <>
      {burst(52, 50, 30, accent)}
      {burst(250, 42, 22, accent2)}
      {burst(205, 28, 11, accent)}
      {scatter(
        STAR,
        accent,
        [
          [40, 350, 0.7],
          [260, 330, 0.9],
          [150, 375, 0.6],
          [30, 300, 0.5],
        ],
        0.8,
      )}
    </>
  ),
  "night-sky": (accent, accent2) => (
    <>
      <path d="M252,36 a22,22 0 1,0 18,34 a17,17 0 1,1 -18,-34Z" fill={accent2} />
      {scatter(STAR, accent, [
        [40, 40, 0.8],
        [90, 26, 0.5],
        [190, 52, 0.6],
        [30, 110, 0.5],
        [275, 120, 0.5],
      ])}
      <path
        d="M10,380 q20,-24 44,-12 q16,-20 40,-4 q20,-14 36,6 Z M190,385 q18,-22 40,-10 q16,-18 36,-2 q16,-8 26,10 Z"
        fill={accent}
        opacity="0.35"
      />
    </>
  ),
  baubles: (accent, accent2) => (
    <>
      {[
        [50, 40, 12],
        [92, 70, 9],
        [208, 64, 10],
        [252, 36, 13],
      ].map(([x = 0, length = 0, radius = 0], index) => (
        <g key={x}>
          <line x1={x} y1="0" x2={x} y2={length} stroke={accent} strokeWidth="0.8" />
          <circle cx={x} cy={length + radius} r={radius} fill={index % 2 ? accent2 : accent} />
          <rect x={x - 3} y={length - 2} width="6" height="4" fill={accent} />
        </g>
      ))}
      {snowflake(30, 330, 7, accent)}
      {snowflake(270, 300, 9, accent)}
      {snowflake(150, 372, 6, accent)}
      {snowflake(80, 370, 5, accent)}
      {snowflake(225, 365, 6, accent)}
    </>
  ),
  flowers: (accent, accent2) => (
    <>
      {scatter(LEAF, accent2, [
        [18, 70, 1.1, 40],
        [60, 22, 1.1, -30],
        [240, 368, 1.1, 210],
        [282, 330, 1.1, 140],
      ])}
      {flower(36, 36, accent, accent2, 1.3)}
      {flower(76, 56, accent, "#fff", 0.8)}
      {flower(264, 364, accent, accent2, 1.3)}
      {flower(226, 344, accent, "#fff", 0.8)}
    </>
  ),
  sparkles: (accent, accent2) => (
    <>
      {scatter(STAR, accent, [
        [40, 44, 1.4],
        [262, 60, 1],
        [30, 340, 0.9],
        [268, 352, 1.4],
      ])}
      {scatter(STAR, accent2, [
        [70, 70, 0.6],
        [236, 32, 0.6],
        [240, 330, 0.6],
        [62, 368, 0.6],
      ])}
    </>
  ),
};
