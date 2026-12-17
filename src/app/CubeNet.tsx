import type { Face } from "../cube/cube";

// cstimer's default colour scheme: white top, green front.
const COLORS: Record<Face, string> = {
  U: "#ffffff",
  R: "#e8202a",
  F: "#1fb045",
  D: "#fdd835",
  L: "#ff8c1a",
  B: "#1e62d6",
};

// Where each face sits in the cross-shaped net, in 3x3 blocks (column, row).
const PLACE: Record<Face, [number, number]> = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
const ORDER: Face[] = ["U", "R", "F", "D", "L", "B"];

/** Draws 54 facelets (URFDLB order, 9 per face) as a flat net. */
export function CubeNet({ facelets }: { facelets: string }) {
  return (
    <div className="cube-net" data-testid="cube-net">
      {ORDER.map((face, f) => {
        const [col, row] = PLACE[face];
        return (
          <div
            key={face}
            className="net-face"
            data-face={face}
            style={{ gridColumn: `${col * 3 + 1} / span 3`, gridRow: `${row * 3 + 1} / span 3` }}
          >
            {facelets
              .slice(f * 9, f * 9 + 9)
              .split("")
              .map((color, i) => (
                <div key={i} className="sticker" data-color={color} style={{ background: COLORS[color as Face] }} />
              ))}
          </div>
        );
      })}
    </div>
  );
}
