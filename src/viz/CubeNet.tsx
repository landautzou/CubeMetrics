import type { Face } from "../cube/cube";

const COLORS: Record<Face, string> = {
  U: "#ffffff",
  R: "#ff0000",
  F: "#00dd00",
  D: "#ffff00",
  L: "#ffaa00",
  B: "#0000ff",
};

const PLACE: Record<Face, [number, number]> = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
const ORDER: Face[] = ["U", "R", "F", "D", "L", "B"];
const LINE = 0.07;
const SPACE = 0.25;
const FACE = 3 + LINE;
const STEP = FACE + SPACE;

export function CubeNet({ facelets }: { facelets: string }) {
  return (
    <svg
      className="cube-net"
      data-testid="cube-net"
      viewBox={`0 0 ${4 * STEP - SPACE} ${3 * STEP - SPACE}`}
      role="img"
      aria-label="The scrambled cube"
    >
      {ORDER.map((face, f) => {
        const [col, row] = PLACE[face];
        const left = col * STEP;
        const top = row * STEP;
        return (
          <g key={face} data-face={face}>
            <rect data-edge="" x={left} y={top} width={FACE} height={FACE} fill="#000" />
            {facelets
              .slice(f * 9, f * 9 + 9)
              .split("")
              .map((color, i) => (
                <rect
                  key={i}
                  data-color={color}
                  x={left + LINE + (i % 3)}
                  y={top + LINE + Math.floor(i / 3)}
                  width={1 - LINE}
                  height={1 - LINE}
                  fill={COLORS[color as Face]}
                />
              ))}
          </g>
        );
      })}
    </svg>
  );
}
